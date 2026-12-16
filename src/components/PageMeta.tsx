import { Helmet } from 'react-helmet-async'
import {
  absoluteImageUrl,
  absoluteUrl,
  DEFAULT_OG_IMAGE,
  SITE_NAME,
} from '../lib/site'

type PageMetaProps = {
  title: string
  description: string
  path?: string
  image?: string
  type?: 'website' | 'article'
  noIndex?: boolean
  noFollow?: boolean
}

export function PageMeta({
  title,
  description,
  path = '/',
  image = DEFAULT_OG_IMAGE,
  type = 'website',
  noIndex = false,
  noFollow = false,
}: PageMetaProps) {
  const url = absoluteUrl(path)
  const imageUrl = absoluteImageUrl(image)

  return (
    <Helmet>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />

      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content={imageUrl} />
      <meta property="og:url" content={url} />
      <meta property="og:type" content={type} />
      <meta property="og:site_name" content={SITE_NAME} />

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={imageUrl} />

      {noIndex || noFollow ? (
        <meta
          name="robots"
          content={[noIndex ? 'noindex' : null, noFollow ? 'nofollow' : null]
            .filter(Boolean)
            .join(', ')}
        />
      ) : null}
    </Helmet>
  )
}
