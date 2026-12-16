const PACIFIC = ['CA', 'WA', 'OR', 'NV'] as const
const MOUNTAIN = ['CO', 'NM', 'UT', 'MT', 'ID', 'WY'] as const
const CENTRAL = [
  'IL',
  'TX',
  'TN',
  'LA',
  'MN',
  'WI',
  'MO',
  'AL',
  'MS',
  'IA',
  'OK',
  'KS',
  'NE',
  'AR',
] as const

export function timezoneFromShopState(state: string | null | undefined): string {
  const code = state?.trim().toUpperCase()
  if (!code) return 'America/New_York'
  if (code === 'AK') return 'America/Anchorage'
  if (code === 'HI') return 'Pacific/Honolulu'
  if (code === 'AZ') return 'America/Phoenix'
  if ((PACIFIC as readonly string[]).includes(code)) return 'America/Los_Angeles'
  if ((MOUNTAIN as readonly string[]).includes(code)) return 'America/Denver'
  if ((CENTRAL as readonly string[]).includes(code)) return 'America/Chicago'
  return 'America/New_York'
}
