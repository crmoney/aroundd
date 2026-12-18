import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const sitemapPath = join(rootDir, 'api/sitemap.ts')
const sitemapSource = readFileSync(sitemapPath, 'utf8')

if (sitemapSource.includes('../src/')) {
  throw new Error('api/sitemap.ts must not import from ../src/')
}

if (sitemapSource.toLowerCase().includes('attyc')) {
  throw new Error('api/sitemap.ts still mentions Attyc')
}

const handlerModule = await import(pathToFileURL(sitemapPath).href)
const handler = handlerModule.default

let statusCode = 0
let body = ''
let contentType = ''

const res = {
  setHeader(name, value) {
    if (name.toLowerCase() === 'content-type') {
      contentType = value
    }
  },
  status(code) {
    statusCode = code
    return this
  },
  send(payload) {
    body = payload
  },
}

await handler({ headers: { host: 'localhost:5173' } }, res)

if (statusCode !== 200) {
  throw new Error(`Expected status 200, got ${statusCode}: ${body}`)
}

if (!contentType.includes('xml')) {
  throw new Error(`Expected XML content type, got ${contentType}`)
}

if (!body.includes('<loc>http://localhost:5173/savannah-ga</loc>')) {
  throw new Error('Sitemap is missing the Savannah town URL')
}

if (body.toLowerCase().includes('attyc')) {
  throw new Error('Sitemap response still mentions Attyc')
}

console.log('Sitemap self-check passed')
console.log(`XML size: ${body.length} bytes`)
