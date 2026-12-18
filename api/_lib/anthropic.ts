const DEFAULT_MODEL = 'claude-haiku-5-5'

export function anthropicModelName(): string {
  const raw = process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL
  return /^[a-zA-Z0-9._:-]{1,80}$/.test(raw) ? raw : DEFAULT_MODEL
}

type AnthropicResponse = {
  content?: Array<{ type?: string; text?: string }>
  error?: { message?: string }
}

export class AnthropicError extends Error {
  readonly code: 'not_configured' | 'timeout' | 'model_failed' | 'empty_response'

  constructor(code: AnthropicError['code'], message: string) {
    super(message)
    this.name = 'AnthropicError'
    this.code = code
  }
}

/** One text-only Messages API call. Returns the concatenated text blocks. */
export async function askAnthropicText(
  prompt: string,
  options: { maxTokens?: number; timeoutMs?: number; system?: string } = {},
): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim()
  if (!apiKey) throw new AnthropicError('not_configured', 'ANTHROPIC_API_KEY is not set')

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 30_000)
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: anthropicModelName(),
        max_tokens: options.maxTokens ?? 1024,
        ...(options.system ? { system: options.system } : {}),
        messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
      }),
    })
    const payload = (await response.json().catch(() => null)) as AnthropicResponse | null
    if (!response.ok) {
      throw new AnthropicError(
        'model_failed',
        `Anthropic API ${response.status}: ${payload?.error?.message ?? 'request failed'}`.slice(0, 300),
      )
    }
    const text = (payload?.content ?? [])
      .filter((block) => block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text)
      .join('\n')
      .trim()
    if (!text) throw new AnthropicError('empty_response', 'Anthropic API returned no text')
    return text
  } catch (err) {
    if (err instanceof AnthropicError) throw err
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AnthropicError('timeout', 'Anthropic API timed out')
    }
    throw new AnthropicError('model_failed', err instanceof Error ? err.message : String(err))
  } finally {
    clearTimeout(timer)
  }
}

/** Parse a JSON object from model output, tolerating ```json fences or surrounding prose. */
export function parseModelJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  const candidates = [trimmed]
  const start = trimmed.indexOf('{')
  const end = trimmed.lastIndexOf('}')
  if (start >= 0 && end > start) candidates.push(trimmed.slice(start, end + 1))
  for (const candidate of candidates) {
    try {
      const value = JSON.parse(candidate) as unknown
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        return value as Record<string, unknown>
      }
    } catch {
      // try the next candidate
    }
  }
  return null
}
