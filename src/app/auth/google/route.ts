import { NextResponse, type NextRequest } from 'next/server'
import { PKCE_COOKIE, createAuthorizeUrl, googleConfigured, type GoogleTarget } from '@/lib/googleAuth'

/** GET /auth/google?to=admin|portal — start "Login with Google". */
export async function GET(request: NextRequest) {
  const to: GoogleTarget = request.nextUrl.searchParams.get('to') === 'admin' ? 'admin' : 'portal'
  const origin = request.nextUrl.origin
  if (!googleConfigured) return NextResponse.redirect(`${origin}/${to}?error=google-setup`)

  const { verifier, authorizeUrl } = createAuthorizeUrl(origin)
  const res = NextResponse.redirect(authorizeUrl)
  res.cookies.set(PKCE_COOKIE, `${to}.${verifier}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/auth/callback',
    maxAge: 60 * 10,
  })
  return res
}
