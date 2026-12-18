/** The only account that can use admin pages. Change this when the admin address changes. */
export const ADMIN_EMAIL = 'hello@createmoney.co'

export function isAdminEmail(email: string | null | undefined): boolean {
  return email?.trim().toLowerCase() === ADMIN_EMAIL
}
