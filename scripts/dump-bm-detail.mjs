import { fetchUrlContent } from '../api/_lib/eventReader.js'
import {
  parseBookmanagerStoreConfig,
  fetchBookmanagerEventList,
  fetchBookmanagerEventDetail,
} from '../api/_lib/bookmanager.js'

const sourceUrl = 'https://www.booksaremagic.net/events'
const { body } = await fetchUrlContent(new URL(sourceUrl), 'text/html')
const config = parseBookmanagerStoreConfig(body, sourceUrl)
const rows = await fetchBookmanagerEventList(config, 'America/New_York', { limit: 50 })
for (const needle of ['Rancy', 'Maddow', 'Blaeser']) {
  const row = rows.find((r) => String(r.title ?? '').includes(needle))
  if (!row) continue
  const detail = await fetchBookmanagerEventDetail(config, String(row.id))
  console.log('\n====', row.title, '====')
  console.log(JSON.stringify(detail, null, 2))
}
