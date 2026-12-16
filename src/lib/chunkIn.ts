export const IN_FILTER_CHUNK_SIZE = 100

export function chunkArray<T>(items: T[], size = IN_FILTER_CHUNK_SIZE): T[][] {
  if (items.length === 0) return []

  const chunks: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size))
  }
  return chunks
}
