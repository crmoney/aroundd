import type { ShopType } from '../types/database'

export const BOOKSTORE_PROMPTS = [
  'What did you walk out with?',
  'Which shelf pulled you in?',
  'What would you tell a friend about this place?',
  'Who was behind the counter?',
] as const

export const RECORD_STORE_PROMPTS = [
  'What was playing when you walked in?',
  'What did you dig up?',
  'Which bin was worth the time?',
  'What would you tell a friend about this place?',
] as const

export function getPromptsForShopType(shopType: ShopType): readonly string[] {
  if (shopType === 'record_store') return RECORD_STORE_PROMPTS
  return BOOKSTORE_PROMPTS
}

export function nextPromptIndex(currentIndex: number, promptCount: number): number {
  if (promptCount <= 0) return 0
  return (currentIndex + 1) % promptCount
}

export function pickStablePrompt(shopType: ShopType, seed: string): string {
  const prompts = getPromptsForShopType(shopType)
  if (prompts.length === 0) return ''
  let hash = 0
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) | 0
  }
  return prompts[Math.abs(hash) % prompts.length] ?? prompts[0]
}
