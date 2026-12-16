export function serverErrorMessage(status: number): string {
  return `Server error (status ${status}). Check the Vercel logs.`
}

export async function readJsonResponse<T>(response: Response): Promise<T | null> {
  const text = await response.text()
  if (!text.trim()) return null
  try {
    return JSON.parse(text) as T
  } catch {
    return null
  }
}
