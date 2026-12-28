/**
 * HTML → plain text for text that came from calendars, feeds and pages.
 * Dependency-free so the frontend can use the same conversion.
 */

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  shy: '',
  zwj: '',
  zwnj: '',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  sbquo: '‚',
  ldquo: '“',
  rdquo: '”',
  bdquo: '„',
  laquo: '«',
  raquo: '»',
  bull: '•',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
  deg: '°',
  cent: '¢',
  pound: '£',
  euro: '€',
  yen: '¥',
  sect: '§',
  para: '¶',
  times: '×',
  divide: '÷',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  eacute: 'é',
  egrave: 'è',
  ecirc: 'ê',
  aacute: 'á',
  agrave: 'à',
  acirc: 'â',
  atilde: 'ã',
  auml: 'ä',
  ccedil: 'ç',
  iacute: 'í',
  ntilde: 'ñ',
  oacute: 'ó',
  ocirc: 'ô',
  ouml: 'ö',
  uacute: 'ú',
  uuml: 'ü',
}

function codePointToText(code: number): string {
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return ''
  return String.fromCodePoint(code)
}

export function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);?/gi, (match, body: string) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X'
      return codePointToText(Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10))
    }
    const named = NAMED_ENTITIES[body.toLowerCase()]
    return named ?? match
  })
}

const LINE_BREAK_TAGS = /<\s*\/?\s*(?:br|p|div|li|ul|ol|h[1-6]|tr|table|section|article|blockquote|address)\b[^>]*>/gi
const ANY_TAG = /<\/?[a-z!?][^>]*>/gi
const HAS_TAG = /<\/?[a-z!?][^>]*>/i

function stripTags(value: string): string {
  return value
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(LINE_BREAK_TAGS, '\n')
    .replace(ANY_TAG, ' ')
}

/** Plain-text lines, in order, with empty lines dropped. */
export function htmlToPlainLines(value: unknown): string[] {
  if (value == null) return []
  let text = String(value).replace(/\r\n?/g, '\n')
  // Feeds often double-encode markup (&lt;p&gt;, &amp;nbsp;), so repeat until nothing changes.
  for (let pass = 0; pass < 3; pass += 1) {
    const next = decodeHtmlEntities(stripTags(text))
    if (next === text) break
    text = next
  }
  if (HAS_TAG.test(text)) text = text.replace(ANY_TAG, ' ')
  return text
    .split('\n')
    .map((line) => line.replace(/[\s\u00a0\u200b\u2028\u2029\ufeff]+/g, ' ').trim())
    .filter(Boolean)
}

/** Tags removed, entities decoded, whitespace collapsed, trimmed. */
export function htmlToPlainText(value: unknown): string {
  return htmlToPlainLines(value).join(' ').replace(/\s+/g, ' ').trim()
}

/** Like htmlToPlainText, but empty results become null. */
export function plainTextOrNull(value: unknown, maxLength?: number): string | null {
  const text = htmlToPlainText(value)
  if (!text) return null
  return maxLength ? text.slice(0, maxLength).trim() : text
}
