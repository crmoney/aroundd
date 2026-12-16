import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const blogPostsPath = join(rootDir, 'api/blog-posts.json')
const sitemapPath = join(rootDir, 'api/sitemap.ts')

const blogPosts = JSON.parse(readFileSync(blogPostsPath, 'utf8'))
const sitemapSource = readFileSync(sitemapPath, 'utf8')

if (sitemapSource.includes('../src/')) {
  throw new Error('api/sitemap.ts must not import from ../src/')
}

if (!Array.isArray(blogPosts) || blogPosts.length === 0) {
  throw new Error('api/blog-posts.json must contain at least one blog post')
}

for (const post of blogPosts) {
  if (!post.slug || !post.date) {
    throw new Error('Each blog post entry must include slug and date')
  }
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

await handler({}, res)

if (statusCode !== 200) {
  throw new Error(`Expected status 200, got ${statusCode}: ${body}`)
}

if (!contentType.includes('xml')) {
  throw new Error(`Expected XML content type, got ${contentType}`)
}

if (!body.startsWith('<?xml')) {
  throw new Error('Sitemap response is not valid XML')
}

if (!body.includes('<loc>https://attyc.co/blog/')) {
  throw new Error('Sitemap is missing blog URLs')
}

console.log('Sitemap self-check passed')
console.log(`Blog entries bundled: ${blogPosts.length}`)
console.log(`XML size: ${body.length} bytes`)
