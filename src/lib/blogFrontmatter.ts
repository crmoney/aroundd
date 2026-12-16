export type ParsedFrontmatter = {
  data: Record<string, string>
  content: string
}

function parseQuotedValue(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1)
  }

  return value
}

export function parseFrontmatter(raw: string): ParsedFrontmatter {
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  const trimmed = normalized.trimStart()

  if (!trimmed.startsWith('---')) {
    return { data: {}, content: trimmed }
  }

  const closingIndex = trimmed.indexOf('\n---', 3)
  if (closingIndex === -1) {
    return { data: {}, content: trimmed }
  }

  const frontmatterBlock = trimmed.slice(3, closingIndex).trim()
  const content = trimmed.slice(closingIndex + 4).replace(/^\n?/, '')

  const data: Record<string, string> = {}

  for (const line of frontmatterBlock.split('\n')) {
    const trimmedLine = line.trim()
    if (!trimmedLine || trimmedLine.startsWith('#')) continue

    const colonIndex = trimmedLine.indexOf(':')
    if (colonIndex === -1) continue

    const key = trimmedLine.slice(0, colonIndex).trim()
    const value = parseQuotedValue(trimmedLine.slice(colonIndex + 1).trim())
    data[key] = value
  }

  return { data, content }
}
