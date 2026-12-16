import { parseFrontmatter } from './blogFrontmatter'

export type BlogPostMeta = {
  title: string
  date: string
  excerpt: string
  slug: string
  featuredImage: string
}

export type BlogPost = BlogPostMeta & {
  content: string
}

export { parseFrontmatter } from './blogFrontmatter'

const postFiles = import.meta.glob('../content/blog/*.md', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>

function parsePost(raw: string): BlogPost {
  const { data, content } = parseFrontmatter(raw)
  const title = data.title ?? ''
  const date = data.date ?? ''
  const excerpt = data.excerpt ?? ''
  const slug = data.slug ?? ''
  const featuredImage = data.featuredImage ?? ''

  if (!title || !date || !excerpt || !slug || !featuredImage) {
    throw new Error(
      'Blog post frontmatter must include title, date, excerpt, slug, and featuredImage',
    )
  }

  return {
    title,
    date,
    excerpt,
    slug,
    featuredImage,
    content: content.trim(),
  }
}

const allPosts = Object.values(postFiles)
  .map(parsePost)
  .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

export function getAllPosts(): BlogPostMeta[] {
  return allPosts.map(({ title, date, excerpt, slug, featuredImage }) => ({
    title,
    date,
    excerpt,
    slug,
    featuredImage,
  }))
}

export function getFeaturedImageUrl(featuredImage: string): string {
  const normalized = featuredImage.replace(/^\/+/, '')
  return `/${normalized
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/')}`
}

export function getPostBySlug(slug: string): BlogPost | undefined {
  return allPosts.find((post) => post.slug === slug)
}

export function formatBlogDate(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

export const ATTYCAN_TAGLINE =
  'Notes for Attycans: bookstores, record shops, and the people who love them.'
