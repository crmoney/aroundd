import { useParams } from 'react-router-dom'
import { isUuid } from '../lib/eventCity'
import { EventDetailPage } from './EventDetailPage'
import { EventsBrowse } from '../components/events/EventsBrowse'

export function EventsSlugRouter() {
  const { slugOrId } = useParams()
  const segment = slugOrId?.trim() ?? ''

  if (!segment) {
    return <EventsBrowse />
  }

  if (isUuid(segment)) {
    return <EventDetailPage />
  }

  return <EventsBrowse citySlug={segment} />
}
