import sharp from 'sharp'
import { stat } from 'node:fs/promises'

const SOURCE = 'public/images/attyc hero.jpg'
/** Original source for the home hero (yellow beanie, book table). */
const DESKTOP = { left: 2100, top: 0, width: 3648, height: 4560 }
const MOBILE = { left: 1500, top: 280, width: 5100, height: 3825 }

async function writeVariant(path, extract, width, height) {
  await sharp(SOURCE)
    .extract(extract)
    .resize(width, height, { fit: 'cover', position: 'centre' })
    .webp({ quality: 80, effort: 6 })
    .toFile(path)
  const { size } = await stat(path)
  console.log(`${path} — ${Math.round(size / 1024)} KB`)
}

await writeVariant('public/images/attyc-hero-1200.webp', DESKTOP, 1200, 1500)
await writeVariant('public/images/attyc-hero-700.webp', MOBILE, 700, 525)
