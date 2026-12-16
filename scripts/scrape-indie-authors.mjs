import { fetchUrlContent } from '../api/_lib/eventReader.js'
import { parse } from 'node-html-parser'

const urls = [
  'https://bookpassage.com/event/greg-gaar-san-francisco-street-scenes',
  'https://www.mcnallyjackson.com/event/2026-04-15/reading-jenny-offill',
]

for (const url of urls) {
  console.log('\nURL', url)
  const { body } = await fetchUrlContent(new URL(url), 'text/html')
  const root = parse(body)
  const authors = root.querySelectorAll('.product-list__author')
  console.log('product-list__author count', authors.length)
  for (const a of authors) console.log(' ', a.text?.trim())
  const details = root.querySelectorAll('.event-details__description, .field--name-body')
  for (const d of details.slice(0, 2)) console.log('body snippet', d.text?.trim().slice(0, 400))
}
