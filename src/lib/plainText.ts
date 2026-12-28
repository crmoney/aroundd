import { htmlToPlainLines, htmlToPlainText } from '../../api/_lib/plainText'

export { htmlToPlainLines, htmlToPlainText }

export function plainTextOrNull(value: unknown): string | null {
  return htmlToPlainText(value) || null
}

/** Plain text that keeps paragraph breaks as newlines (for descriptions). */
export function plainParagraphsOrNull(value: unknown): string | null {
  return htmlToPlainLines(value).join('\n') || null
}
