/**
 * Session cookie helpers for /admin and /portal. Server-only, and deliberately
 * NOT in a 'use server' file: anything exported from those becomes a callable
 * Server Action, and these must never be reachable from the browser.
 */
import { createHash } from 'node:crypto'
import { adminEmails, signValue } from '@/lib/googleAuth'

export const ADMIN_COOKIE = 'mb_admin'
export const CLIENT_COOKIE = 'mb_client'

export const sessionCookie = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: 60 * 60 * 24 * 30,
}

/** Cookie value for a password login (changes whenever ADMIN_PASSWORD changes). */
export function adminPasswordToken(): string | null {
  const pw = process.env.ADMIN_PASSWORD
  if (!pw) return null
  return createHash('sha256').update(`mbjare-admin:${pw}`).digest('hex')
}

/** Cookie value for a Google login by an allow-listed admin email. */
export function adminGoogleToken(email: string): string {
  return `g:${email}:${signValue(`admin:${email}`)}`
}

export function isValidAdminCookie(value: string | undefined): boolean {
  if (!value) return false
  const pw = adminPasswordToken()
  if (pw && value === pw) return true
  if (!value.startsWith('g:')) return false
  const email = value.slice(2, value.lastIndexOf(':'))
  // Removing an email from ADMIN_EMAILS logs that person out immediately
  return adminEmails().includes(email) && value === adminGoogleToken(email)
}

const clientSecret = () => process.env.SUPABASE_SERVICE_ROLE_KEY ?? 'mbjare-portal'

function clientSig(id: string): string {
  return createHash('sha256').update(`${id}:${clientSecret()}`).digest('hex').slice(0, 32)
}

export function clientCookieValue(id: string): string {
  return `${id}.${clientSig(id)}`
}

/** Client id from a signed portal cookie, or null if missing / tampered. */
export function clientIdFromCookie(raw: string | undefined): string | null {
  if (!raw) return null
  const [id, sig] = raw.split('.')
  return id && sig === clientSig(id) ? id : null
}
