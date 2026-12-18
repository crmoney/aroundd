import { Helmet } from 'react-helmet-async'
import { absoluteImageUrl, absoluteUrl, SITE_NAME } from '../lib/site'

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
  image,
  type = 'website',
  noIndex = false,
  noFollow = false,
}: PageMetaProps) {
  const url = absoluteUrl(path)
  const imageUrl = image ? absoluteImageUrl(image) : null

  return (
    <Helmet>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />

      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      {imageUrl ? <meta property="og:image" content={imageUrl} /> : null}
      <meta property="og:url" content={url} />
      <meta property="og:type" content={type} />
      <meta property="og:site_name" content={SITE_NAME} />

      <meta name="twitter:card" content={imageUrl ? 'summary_large_image' : 'summary'} />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      {imageUrl ? <meta name="twitter:image" content={imageUrl} /> : null}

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
