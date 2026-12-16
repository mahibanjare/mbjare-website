import { NextResponse, type NextRequest } from 'next/server'
import { PKCE_COOKIE, adminEmails, exchangeCode } from '@/lib/googleAuth'
import { ADMIN_COOKIE, CLIENT_COOKIE, adminGoogleToken, clientCookieValue, sessionCookie } from '@/lib/sessions'
import { sbSelectWhere } from '@/lib/supabase'

interface ClientRow {
  id: string
  active: boolean
}

/** Google sends the user back here (via Supabase) with a one-time code. */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin
  const [target, verifier] = (request.cookies.get(PKCE_COOKIE)?.value ?? '').split('.')
  const to = target === 'admin' ? 'admin' : 'portal'
  const fail = (reason: string) => {
    const res = NextResponse.redirect(`${origin}/${to}?error=${reason}`)
    res.cookies.delete({ name: PKCE_COOKIE, path: '/auth/callback' })
    return res
  }

  const code = request.nextUrl.searchParams.get('code')
  if (!code || !verifier) return fail('google-failed')

  const email = await exchangeCode(code, verifier)
  if (!email) return fail('google-failed')

  let cookie: { name: string; value: string }
  if (to === 'admin') {
    if (!adminEmails().includes(email)) return fail('not-admin')
    cookie = { name: ADMIN_COOKIE, value: adminGoogleToken(email) }
  } else {
    const rows = await sbSelectWhere<ClientRow>('mbjare_clients', 'email', email, 'sort.asc')
    const client = rows?.find((r) => r.active)
    if (!client) return fail('not-client')
    cookie = { name: CLIENT_COOKIE, value: clientCookieValue(client.id) }
  }

  const res = NextResponse.redirect(`${origin}/${to}`)
  res.cookies.set(cookie.name, cookie.value, sessionCookie)
  res.cookies.delete({ name: PKCE_COOKIE, path: '/auth/callback' })
  return res
}
