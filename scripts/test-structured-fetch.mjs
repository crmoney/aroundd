import { fetchStructuredPerformersForEventUrl } from '../api/_lib/eventPeopleFetch.js'
import { RobotsCache } from '../api/_lib/eventReader.js'

const robots = new RobotsCache()
const cache = new Map()

const bam = await fetchStructuredPerformersForEventUrl(
  'https://www.booksaremagic.net/events/6464620261105',
  {
    robots,
    shopName: 'Books Are Magic',
    shopTimezone: 'America/New_York',
    eventSourcePageUrl: 'https://www.booksaremagic.net/events',
    bookmanagerConfigCache: cache,
  },
)
console.log('BAM Rancy:', bam)

const passage = await fetchStructuredPerformersForEventUrl(
  'https://bookpassage.com/event/pete-mcbride-meet-greet-signing',
  {
    robots,
    shopName: 'Book Passage',
    shopTimezone: 'America/Los_Angeles',
    eventSourcePageUrl: 'https://bookpassage.com/calendar',
    bookmanagerConfigCache: cache,
  },
)
console.log('Book Passage Pete McBride:', passage)
