/**
 * "Login with Google" for /admin and /portal, via Supabase Auth (PKCE),
 * without the supabase-js dependency. Server-side only.
 *
 * Supabase only proves *who* the Google user is; access is still decided here:
 *  - admin  → email must be listed in the ADMIN_EMAILS env var (comma separated)
 *  - portal → email must belong to an active row in mbjare_clients
 */
import { createHash, createHmac, randomBytes } from 'node:crypto'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY

export type GoogleTarget = 'admin' | 'portal'

export const PKCE_COOKIE = 'mb_pkce'

export const googleConfigured = Boolean(url && key)

const b64url = (buf: Buffer) => buf.toString('base64url')

export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
}

/** HMAC with a server-only secret — used to sign session cookies. */
export function signValue(value: string): string {
  return createHmac('sha256', key ?? 'mbjare-local').update(value).digest('hex').slice(0, 40)
}

/** New PKCE verifier + the Supabase authorize URL that goes with it. */
export function createAuthorizeUrl(origin: string): { verifier: string; authorizeUrl: string } {
  const verifier = b64url(randomBytes(48))
  const challenge = b64url(createHash('sha256').update(verifier).digest())
  const params = new URLSearchParams({
    provider: 'google',
    redirect_to: `${origin}/auth/callback`,
    code_challenge: challenge,
    code_challenge_method: 's256',
  })
  return { verifier, authorizeUrl: `${url}/auth/v1/authorize?${params}` }
}

/** Swap the one-time code for the signed-in Google user's verified email. */
export async function exchangeCode(code: string, verifier: string): Promise<string | null> {
  if (!googleConfigured) return null
  try {
    const res = await fetch(`${url}/auth/v1/token?grant_type=pkce`, {
      method: 'POST',
      headers: { apikey: key as string, 'Content-Type': 'application/json' },
      body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
      cache: 'no-store',
    })
    if (!res.ok) return null
    const data = (await res.json()) as { user?: { email?: string; email_confirmed_at?: string | null } }
    const email = data.user?.email?.trim().toLowerCase()
    if (!email || !data.user?.email_confirmed_at) return null
    return email
  } catch {
    return null
  }
}
