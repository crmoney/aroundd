import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const blogDir = join(rootDir, 'src/content/blog')
const outputPath = join(rootDir, 'api/blog-posts.json')

function parseQuotedValue(value) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1)
  }

  return value
}

function parseFrontmatter(raw) {
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  const trimmed = normalized.trimStart()

  if (!trimmed.startsWith('---')) {
    return { data: {}, content: trimmed }
  }

  const closingIndex = trimmed.indexOf('\n---', 3)
  if (closingIndex === -1) {
    return { data: {}, content: trimmed }
  }

  const frontmatterBlock = trimmed.slice(3, closingIndex).trim()
  const data = {}

  for (const line of frontmatterBlock.split('\n')) {
    const trimmedLine = line.trim()
    if (!trimmedLine || trimmedLine.startsWith('#')) continue

    const colonIndex = trimmedLine.indexOf(':')
    if (colonIndex === -1) continue

    const key = trimmedLine.slice(0, colonIndex).trim()
    const value = parseQuotedValue(trimmedLine.slice(colonIndex + 1).trim())
    data[key] = value
  }

  return { data }
}

const posts = (existsSync(blogDir) ? readdirSync(blogDir) : [])
  .filter((name) => name.endsWith('.md'))
  .map((filename) => {
    const raw = readFileSync(join(blogDir, filename), 'utf8')
    const { data } = parseFrontmatter(raw)

    if (!data.slug || !data.date) {
      throw new Error(`Blog post ${filename} is missing slug or date frontmatter`)
    }

    return {
      slug: data.slug,
      date: data.date,
    }
  })
  .sort((a, b) => b.date.localeCompare(a.date))

writeFileSync(outputPath, `${JSON.stringify(posts, null, 2)}\n`, 'utf8')
console.log(`Wrote ${posts.length} blog post(s) to api/blog-posts.json`)
