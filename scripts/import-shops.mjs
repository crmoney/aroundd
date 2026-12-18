import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'
import sharp from 'sharp'

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..')
dotenv.config({ path: join(rootDir, '.env') })

const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search'
const CENSUS_GEOCODE_URL =
  'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress'
const PLACES_TEXT_SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText'
const LOOKUP_CACHE_FILENAME = 'lookup-cache.json'
const NOMINATIM_USER_AGENT = 'aroundd place import (hello@createmoney.co)'
const CREATOR_EMAIL = 'hello@createmoney.co'
const GOOGLE_PLACE_ID_NULLABLE = true
const RATE_LIMIT_MS = 1000
const SHOP_PHOTOS_BUCKET = 'shop-photos'
const PHOTOS_DIR = join(rootDir, 'data', 'imports', 'photos')
const MAX_PHOTO_EDGE = 1600
const SQL_CHUNK_SIZE = 100

const VALID_SHOP_TYPES = new Set(['bookstore', 'record_store', 'books_records'])
const VALID_INVENTORY = new Set(['new', 'used', 'new_used'])

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]

    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          inQuotes = false
        }
      } else {
        field += char
      }
      continue
    }

    if (char === '"') {
      inQuotes = true
    } else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (char === '\r') {
      if (text[index + 1] === '\n') {
        index += 1
      }
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += char
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  return rows
}

function sqlLiteral(value) {
  if (value == null) return 'NULL'
  return `'${String(value).replace(/'/g, "''")}'`
}

function sqlNumber(value) {
  if (value == null || Number.isNaN(value)) return 'NULL'
  return String(value)
}

function sqlTextArray(values) {
  if (!values || values.length === 0) return "'{}'::text[]"
  return `ARRAY[${values.map((value) => sqlLiteral(value)).join(', ')}]::text[]`
}

function parseSpecialties(value) {
  const trimmed = value?.trim()
  if (!trimmed) return []
  return trimmed
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
}

function normalizeOptionalText(value) {
  const trimmed = value?.trim()
  return trimmed || null
}

function normalizeEmail(value) {
  const trimmed = value?.trim()
  if (!trimmed) return null
  return trimmed
}

function lookupCacheKey(row) {
  return [row.name, row.street_address, row.city, row.state]
    .map((part) => part.trim().toLowerCase())
    .join('|')
}

function buildOneLineAddress(street, row) {
  const parts = [street, row.postal_city || row.city, row.state].filter(Boolean)
  if (row.zip?.trim()) parts.push(row.zip.trim())
  return parts.join(', ')
}

function loadLookupCache(outputDir) {
  const cachePath = join(outputDir, LOOKUP_CACHE_FILENAME)
  if (!existsSync(cachePath)) {
    return { geocode: {}, googlePlaceId: {} }
  }

  try {
    const parsed = JSON.parse(readFileSync(cachePath, 'utf8'))
    return {
      geocode: parsed.geocode ?? {},
      googlePlaceId: parsed.googlePlaceId ?? {},
    }
  } catch {
    return { geocode: {}, googlePlaceId: {} }
  }
}

function saveLookupCache(outputDir, cache) {
  const cachePath = join(outputDir, LOOKUP_CACHE_FILENAME)
  writeFileSync(cachePath, `${JSON.stringify(cache, null, 2)}\n`, 'utf8')
}

function clearExistingSqlOutputs(csvBaseName, outputDir) {
  const prefix = `${csvBaseName}-import`
  for (const filename of readdirSync(outputDir)) {
    if (filename === `${prefix}.sql` || filename.startsWith(`${prefix}-`)) {
      unlinkSync(join(outputDir, filename))
    }
  }
}

function photoStoragePrefix(osmId, photoFile) {
  if (osmId != null) return String(osmId)
  const base = photoFile.replace(/\.[^.]+$/, '')
  return `file-${base.replace(/[^a-zA-Z0-9._-]+/g, '-')}`
}

function normalizeWebsite(value) {
  const trimmed = value?.trim()
  if (!trimmed) return null

  try {
    const url = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.href
  } catch {
    return null
  }
}

function cleanStreetAddress(address) {
  let cleaned = address.trim()

  cleaned = cleaned.replace(/\([^)]*\)/g, ' ')
  cleaned = cleaned.replace(/,\s*.+$/, '')
  cleaned = cleaned.replace(
    /\b(?:suite|ste|unit|#)\s*[\w-]+\b/gi,
    ' ',
  )
  cleaned = cleaned.replace(/\b1\/2\b/g, ' ')
  cleaned = cleaned.replace(
    /^(\d+)[A-Za-z](?=\s)/,
    (_, digits) => digits,
  )
  cleaned = cleaned.replace(/\s+/g, ' ').trim()

  return cleaned
}

function isNetworkError(error) {
  if (!(error instanceof Error)) return false
  const message = error.message.toLowerCase()
  return (
    error.name === 'TypeError' ||
    message.includes('fetch failed') ||
    message.includes('network') ||
    message.includes('econnreset') ||
    message.includes('etimedout') ||
    message.includes('enotfound') ||
    message.includes('socket')
  )
}

function googleFailureMessage(status) {
  if (status === 401 || status === 403) {
    return 'Google rejected the API key — check GOOGLE_PLACES_IMPORT_KEY in .env'
  }
  if (status === 429) {
    return 'Google Places rate limit exceeded — try again later'
  }
  if (status >= 500) {
    return `Google Places server error (${status}) — try again later`
  }
  if (status === 400) {
    return 'Google rejected the request — check GOOGLE_PLACES_IMPORT_KEY in .env'
  }
  return `Google Places request failed (${status})`
}

async function fetchWithNetworkRetry(url, options, serviceName) {
  try {
    return await fetch(url, options)
  } catch (error) {
    if (!isNetworkError(error)) {
      throw error
    }

    await sleep(RATE_LIMIT_MS)
    try {
      return await fetch(url, options)
    } catch (retryError) {
      const detail = retryError instanceof Error ? retryError.message : String(retryError)
      throw new Error(`${serviceName} network error after retry: ${detail}`)
    }
  }
}

function parseCoordinatesFromNominatimResults(results) {
  if (!Array.isArray(results) || results.length === 0) {
    return null
  }

  const first = results[0]
  const lat = Number.parseFloat(first.lat)
  const lng = Number.parseFloat(first.lon)

  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    return null
  }

  return { lat, lng }
}

async function nominatimRequest(url) {
  await sleep(RATE_LIMIT_MS)

  const response = await fetchWithNetworkRetry(
    url,
    {
      headers: {
        'User-Agent': NOMINATIM_USER_AGENT,
        Accept: 'application/json',
      },
    },
    'Nominatim',
  )

  if (!response.ok) {
    throw new Error(`Nominatim request failed (${response.status}) — stopping import`)
  }

  return response.json()
}

async function geocodeStructured(street, row) {
  const params = new URLSearchParams({
    street,
    city: row.postal_city,
    state: row.state,
    country: 'us',
    format: 'json',
    limit: '1',
  })

  if (row.zip?.trim()) {
    params.set('postalcode', row.zip.trim())
  }

  const results = await nominatimRequest(`${NOMINATIM_SEARCH_URL}?${params.toString()}`)
  return parseCoordinatesFromNominatimResults(results)
}

async function geocodeCensus(oneLineAddress) {
  await sleep(RATE_LIMIT_MS)

  const params = new URLSearchParams({
    address: oneLineAddress,
    benchmark: 'Public_AR_Current',
    format: 'json',
  })

  const response = await fetchWithNetworkRetry(
    `${CENSUS_GEOCODE_URL}?${params.toString()}`,
    { headers: { Accept: 'application/json' } },
    'Census geocoder',
  )

  if (!response.ok) {
    throw new Error(`Census geocoder request failed (${response.status}) — stopping import`)
  }

  const body = await response.json()
  const match = body?.result?.addressMatches?.[0]
  if (!match?.coordinates) return null

  const lng = Number.parseFloat(match.coordinates.x)
  const lat = Number.parseFloat(match.coordinates.y)
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null

  return { lat, lng }
}

async function geocodeNameSearch(row) {
  const params = new URLSearchParams({
    q: `${row.name}, ${row.city}, ${row.state}`,
    format: 'json',
    limit: '1',
    countrycodes: 'us',
  })

  const results = await nominatimRequest(`${NOMINATIM_SEARCH_URL}?${params.toString()}`)
  return parseCoordinatesFromNominatimResults(results)
}

async function resolveCoordinates(row, cache, outputDir) {
  const key = lookupCacheKey(row)
  const cached = cache.geocode[key]
  if (cached) {
    return { lat: cached.lat, lng: cached.lng, method: `${cached.method} (cached)` }
  }

  const cleanedStreet = cleanStreetAddress(row.street_address)
  const attempts = [
    {
      method: 'address',
      run: () => geocodeStructured(row.street_address, row),
    },
  ]

  if (cleanedStreet && cleanedStreet !== row.street_address.trim()) {
    attempts.push({
      method: 'cleaned address',
      run: () => geocodeStructured(cleanedStreet, row),
    })
  }

  attempts.push({
    method: 'census',
    run: () => geocodeCensus(buildOneLineAddress(row.street_address, row)),
  })

  if (cleanedStreet && cleanedStreet !== row.street_address.trim()) {
    attempts.push({
      method: 'census (cleaned)',
      run: () => geocodeCensus(buildOneLineAddress(cleanedStreet, row)),
    })
  }

  attempts.push({
    method: 'name search',
    run: () => geocodeNameSearch(row),
  })

  for (const attempt of attempts) {
    const coords = await attempt.run()
    if (coords) {
      cache.geocode[key] = { lat: coords.lat, lng: coords.lng, method: attempt.method }
      saveLookupCache(outputDir, cache)
      return { ...coords, method: attempt.method }
    }
  }

  return null
}

async function searchGooglePlaceId(row, apiKey, cache, outputDir) {
  const key = lookupCacheKey(row)
  if (Object.hasOwn(cache.googlePlaceId, key)) {
    return cache.googlePlaceId[key]
  }

  const textQuery = `${row.name}, ${row.street_address}, ${row.postal_city}, ${row.state} ${row.zip}`

  let response
  try {
    response = await fetch(PLACES_TEXT_SEARCH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'places.id',
      },
      body: JSON.stringify({ textQuery }),
    })
  } catch (error) {
    if (isNetworkError(error)) {
      await sleep(RATE_LIMIT_MS)
      try {
        response = await fetch(PLACES_TEXT_SEARCH_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': 'places.id',
          },
          body: JSON.stringify({ textQuery }),
        })
      } catch (retryError) {
        const detail = retryError instanceof Error ? retryError.message : String(retryError)
        throw new Error(`Google Places network error after retry: ${detail}`)
      }
    } else {
      throw error
    }
  }

  let body = null
  try {
    body = await response.json()
  } catch {
    body = null
  }

  if (!response.ok || body?.error) {
    throw new Error(googleFailureMessage(response.status))
  }

  const placeId = body.places?.[0]?.id ?? null
  cache.googlePlaceId[key] = placeId
  saveLookupCache(outputDir, cache)
  return placeId
}

function validateRow(row, lineNumber) {
  const missing = ['name', 'street_address', 'postal_city', 'city', 'state', 'shop_type'].filter(
    (key) => !row[key]?.trim(),
  )

  if (missing.length > 0) {
    throw new Error(`Row ${lineNumber}: missing required column(s): ${missing.join(', ')}`)
  }

  if (!VALID_SHOP_TYPES.has(row.shop_type)) {
    throw new Error(`Row ${lineNumber}: invalid shop_type "${row.shop_type}"`)
  }

  const inventory = row.inventory?.trim()
  if (inventory && !VALID_INVENTORY.has(inventory)) {
    throw new Error(`Row ${lineNumber}: invalid inventory "${row.inventory}"`)
  }

  const osmIdRaw = row.osm_id?.trim()
  let osmId = null
  if (osmIdRaw) {
    osmId = Number.parseInt(osmIdRaw, 10)
    if (Number.isNaN(osmId)) {
      throw new Error(`Row ${lineNumber}: invalid osm_id "${row.osm_id}"`)
    }
  }

  return { osmId, inventory: inventory || null }
}

function normalizeSupabaseUrl(url) {
  return url.trim().replace(/\/+$/, '').replace(/\/rest\/v1\/?$/, '')
}

function createImportSupabaseClient() {
  const supabaseUrl = normalizeSupabaseUrl(
    process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '',
  )
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()

  if (!supabaseUrl || !serviceRoleKey) {
    return null
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

async function prepareShopPhotoBuffer(absolutePath) {
  return sharp(absolutePath)
    .rotate()
    .resize(MAX_PHOTO_EDGE, MAX_PHOTO_EDGE, {
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({ quality: 80 })
    .toBuffer()
}

async function uploadShopImportPhoto(supabase, storagePrefix, absolutePath) {
  const storagePath = `import/${storagePrefix}/${randomUUID()}.jpg`
  const buffer = await prepareShopPhotoBuffer(absolutePath)

  const { error } = await supabase.storage.from(SHOP_PHOTOS_BUCKET).upload(storagePath, buffer, {
    upsert: false,
    contentType: 'image/jpeg',
  })

  if (error) {
    throw error
  }

  const { data } = supabase.storage.from(SHOP_PHOTOS_BUCKET).getPublicUrl(storagePath)
  return data.publicUrl
}

async function resolveShopPhoto(row, osmId, supabase, photoUrlByFile) {
  const photoFile = row.photo_file?.trim()
  if (!photoFile) {
    return { googlePhotoUrl: null, photoCredit: row.photo_credit?.trim() || null }
  }

  const cachedUrl = photoUrlByFile.get(photoFile)
  if (cachedUrl) {
    return {
      googlePhotoUrl: cachedUrl,
      photoCredit: row.photo_credit?.trim() || null,
      reusedPhoto: true,
    }
  }

  const absolutePath = join(PHOTOS_DIR, photoFile)
  if (!existsSync(absolutePath)) {
    return { missingPhotoFile: photoFile }
  }

  if (!supabase) {
    throw new Error(
      'Missing VITE_SUPABASE_URL (or SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY for photo uploads',
    )
  }

  const googlePhotoUrl = await uploadShopImportPhoto(
    supabase,
    photoStoragePrefix(osmId, photoFile),
    absolutePath,
  )
  photoUrlByFile.set(photoFile, googlePhotoUrl)
  return {
    googlePhotoUrl,
    photoCredit: row.photo_credit?.trim() || null,
  }
}

function buildInsertStatement(shop) {
  const googlePlaceIdClause = shop.google_place_id
    ? `NOT EXISTS (SELECT 1 FROM shops WHERE google_place_id = ${sqlLiteral(shop.google_place_id)})`
    : 'TRUE'

  return `INSERT INTO shops (
  name,
  address,
  lat,
  lng,
  city,
  state,
  phone,
  hours,
  google_place_id,
  shop_type,
  inventory,
  google_photo_url,
  photo_credit,
  email,
  specialties,
  website,
  created_by,
  is_archived,
  source,
  osm_id
)
SELECT
  ${sqlLiteral(shop.name)},
  ${sqlLiteral(shop.address)},
  ${sqlNumber(shop.lat)},
  ${sqlNumber(shop.lng)},
  ${sqlLiteral(shop.city)},
  ${sqlLiteral(shop.state)},
  ${shop.phone ? sqlLiteral(shop.phone) : 'NULL'},
  NULL,
  ${shop.google_place_id ? sqlLiteral(shop.google_place_id) : 'NULL'},
  ${sqlLiteral(shop.shop_type)},
  ${shop.inventory ? sqlLiteral(shop.inventory) : 'NULL'},
  ${shop.google_photo_url ? sqlLiteral(shop.google_photo_url) : 'NULL'},
  ${shop.photo_credit ? sqlLiteral(shop.photo_credit) : 'NULL'},
  ${shop.email ? sqlLiteral(shop.email) : 'NULL'},
  ${sqlTextArray(shop.specialties)},
  ${shop.website ? sqlLiteral(shop.website) : 'NULL'},
  (SELECT id FROM auth.users WHERE email = ${sqlLiteral(CREATOR_EMAIL)} LIMIT 1),
  false,
  'import',
  ${sqlNumber(shop.osm_id)}
WHERE ${googlePlaceIdClause}
  AND NOT EXISTS (
    SELECT 1
    FROM shops
    WHERE is_archived = false
      AND lower(name) = lower(${sqlLiteral(shop.name)})
      AND lower(city) = lower(${sqlLiteral(shop.city)})
  );`
}

function formatReportLine(row, status) {
  return `${row.name} — ${status}`
}

function schemaAlterStatements() {
  return [
    "ALTER TABLE shops ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'user';",
    'ALTER TABLE shops ADD COLUMN IF NOT EXISTS osm_id bigint;',
    'ALTER TABLE shops ADD COLUMN IF NOT EXISTS website text;',
    'ALTER TABLE shops ADD COLUMN IF NOT EXISTS photo_credit text;',
    'ALTER TABLE shops ADD COLUMN IF NOT EXISTS phone text;',
    'ALTER TABLE shops ADD COLUMN IF NOT EXISTS email text;',
    "ALTER TABLE shops ADD COLUMN IF NOT EXISTS specialties text[] NOT NULL DEFAULT '{}';",
  ]
}

function writeSqlChunkFiles(csvBaseName, sqlInserts, includedOsmIds, outputDir) {
  const chunkCount = Math.max(1, Math.ceil(sqlInserts.length / SQL_CHUNK_SIZE))
  const writtenPaths = []

  for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex += 1) {
    const start = chunkIndex * SQL_CHUNK_SIZE
    const chunkInserts = sqlInserts.slice(start, start + SQL_CHUNK_SIZE)
    const chunkOsmIds = includedOsmIds.slice(start, start + SQL_CHUNK_SIZE).filter((id) => id != null)
    const chunkNumber = chunkIndex + 1
    const suffix = chunkCount === 1 ? '' : `-${chunkNumber}`
    const sqlPath = join(outputDir, `${csvBaseName}-import${suffix}.sql`)

    const sqlParts = [
      '-- Generated by scripts/import-shops.mjs',
      '-- Run in the Supabase SQL Editor.',
      chunkCount > 1
        ? `-- Chunk ${chunkNumber} of ${chunkCount} (${chunkInserts.length} shop(s)).`
        : '',
      '',
      ...schemaAlterStatements(),
      '',
      'BEGIN;',
      '',
      ...chunkInserts.flatMap((statement) => [statement, '']),
      chunkOsmIds.length
        ? `SELECT COUNT(*) AS shops_from_this_chunk_in_database
FROM shops
WHERE source = 'import'
  AND osm_id IN (${chunkOsmIds.join(', ')});`
        : `SELECT ${chunkInserts.length} AS shops_in_this_chunk;`,
      '',
      'COMMIT;',
      '',
    ].filter((line, index, array) => !(line === '' && array[index - 1] === ''))

    writeFileSync(sqlPath, `${sqlParts.join('\n')}\n`, 'utf8')
    writtenPaths.push(sqlPath)
  }

  return writtenPaths
}

async function main() {
  const csvPath = process.argv[2]
  if (!csvPath) {
    console.error('Usage: node scripts/import-shops.mjs data/imports/la-shops.csv')
    process.exit(1)
  }

  const apiKey = process.env.GOOGLE_PLACES_IMPORT_KEY
  if (!apiKey) {
    console.error('Missing GOOGLE_PLACES_IMPORT_KEY in .env')
    process.exit(1)
  }

  const absoluteCsvPath = join(process.cwd(), csvPath)
  const csvBaseName = basename(csvPath).replace(/\.csv$/i, '')
  const outputDir = join(rootDir, 'scripts', 'output')
  mkdirSync(outputDir, { recursive: true })

  const reportPath = join(outputDir, `${csvBaseName}-report.txt`)
  const lookupCache = loadLookupCache(outputDir)
  clearExistingSqlOutputs(csvBaseName, outputDir)

  const rawCsv = readFileSync(absoluteCsvPath, 'utf8').replace(/^\uFEFF/, '')
  const table = parseCsv(rawCsv)
  if (table.length < 2) {
    console.error('CSV must include a header row and at least one data row.')
    process.exit(1)
  }

  const headers = table[0].map((header) => header.trim())
  const rows = table.slice(1).filter((cells) => cells.some((cell) => cell.trim()))

  const reportLines = []
  const sqlInserts = []
  const includedOsmIds = []
  const photoUrlByFile = new Map()
  const supabase = createImportSupabaseClient()
  const needsPhotoUpload = rows.some((cells) => {
    const row = Object.fromEntries(headers.map((header, headerIndex) => [header, (cells[headerIndex] ?? '').trim()]))
    return Boolean(row.photo_file?.trim())
  })

  if (needsPhotoUpload && !supabase) {
    console.error(
      'This CSV includes photo_file values. Set VITE_SUPABASE_URL (or SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY in .env before importing photos.',
    )
    process.exit(1)
  }

  let okCount = 0
  let noCoordinatesCount = 0
  let noGoogleCount = 0
  let excludedNoGoogleCount = 0
  let missingPhotoCount = 0
  let duplicateCount = 0
  const googlePlaceIdToFirstName = new Map()

  for (let index = 0; index < rows.length; index += 1) {
    const cells = rows[index]
    const row = Object.fromEntries(headers.map((header, headerIndex) => [header, (cells[headerIndex] ?? '').trim()]))

    const { osmId, inventory } = validateRow(row, index + 2)
    const website = normalizeWebsite(row.website)
    const phone = normalizeOptionalText(row.phone)
    const email = normalizeEmail(row.email)
    const specialties = parseSpecialties(row.specialties)

    const coordinates = await resolveCoordinates(row, lookupCache, outputDir)
    const googlePlaceId = await searchGooglePlaceId(row, apiKey, lookupCache, outputDir)

    if (!coordinates) {
      noCoordinatesCount += 1
      reportLines.push(formatReportLine(row, 'no coordinates'))
      continue
    }

    if (!googlePlaceId && !GOOGLE_PLACE_ID_NULLABLE) {
      excludedNoGoogleCount += 1
      reportLines.push(formatReportLine(row, `no Google match; geocode: ${coordinates.method}`))
      continue
    }

    if (googlePlaceId) {
      const firstName = googlePlaceIdToFirstName.get(googlePlaceId)
      if (firstName) {
        duplicateCount += 1
        reportLines.push(formatReportLine(row, `duplicate of ${firstName}`))
        continue
      }
      googlePlaceIdToFirstName.set(googlePlaceId, row.name)
    }

    let photoResult
    try {
      photoResult = await resolveShopPhoto(row, osmId, supabase, photoUrlByFile)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'photo upload failed'
      reportLines.push(formatReportLine(row, `photo error: ${message}`))
      continue
    }

    let statusSuffix = ''
    if (photoResult.googlePhotoUrl) {
      statusSuffix = photoResult.reusedPhoto ? '; photo reused' : '; photo uploaded'
    } else if (photoResult.missingPhotoFile) {
      missingPhotoCount += 1
      statusSuffix = `; missing photo file: ${photoResult.missingPhotoFile}`
    }

    if (!googlePlaceId) {
      noGoogleCount += 1
      reportLines.push(
        formatReportLine(row, `no Google match; geocode: ${coordinates.method}${statusSuffix}`),
      )
    } else {
      okCount += 1
      reportLines.push(formatReportLine(row, `OK; geocode: ${coordinates.method}${statusSuffix}`))
    }

    sqlInserts.push(
      buildInsertStatement({
        name: row.name,
        address: row.street_address,
        city: row.city,
        state: row.state,
        shop_type: row.shop_type,
        inventory,
        lat: coordinates.lat,
        lng: coordinates.lng,
        google_place_id: googlePlaceId,
        google_photo_url: photoResult.googlePhotoUrl ?? null,
        photo_credit: photoResult.photoCredit ?? null,
        phone,
        email,
        specialties,
        website,
        osm_id: osmId,
      }),
    )
    includedOsmIds.push(osmId)
  }

  const sqlPaths = writeSqlChunkFiles(csvBaseName, sqlInserts, includedOsmIds, outputDir)
  writeFileSync(reportPath, `${reportLines.join('\n')}\n`, 'utf8')

  console.log(`Processed ${rows.length} row(s) from ${csvPath}`)
  console.log(`  OK: ${okCount}`)
  console.log(`  No coordinates: ${noCoordinatesCount}`)
  console.log(`  No Google match (included): ${noGoogleCount}`)
  if (excludedNoGoogleCount > 0) {
    console.log(`  No Google match (excluded): ${excludedNoGoogleCount}`)
  }
  if (missingPhotoCount > 0) {
    console.log(`  Missing photo files: ${missingPhotoCount}`)
  }
  if (duplicateCount > 0) {
    console.log(`  Batch duplicates skipped: ${duplicateCount}`)
  }
  console.log(`  SQL inserts written: ${sqlInserts.length}`)
  console.log(`  Lookup cache entries: ${Object.keys(lookupCache.geocode).length} geocode, ${Object.keys(lookupCache.googlePlaceId).length} Google`)
  console.log(`  Unique photos uploaded: ${photoUrlByFile.size}`)
  for (const sqlPath of sqlPaths) {
    console.log(`Wrote ${sqlPath}`)
  }
  console.log(`Wrote ${reportPath}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
