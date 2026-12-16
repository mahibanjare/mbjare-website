const ERRORS: Record<string, string> = {
  'google-failed': 'Google login complete nahi hua. Dobara try karein.',
  'google-setup': 'Google login abhi setup nahi hai.',
  'not-admin': 'Is Google account ko admin access nahi hai.',
  'not-client':
    'Is Google email se koi client account nahi mila. Wahi email use karein jo humne aapke account me daala hai, ya WhatsApp par message karein.',
}

export function googleError(code: string | string[] | undefined): string | null {
  return typeof code === 'string' ? (ERRORS[code] ?? null) : null
}

/** Plain link (no JS needed) that starts the Google sign-in flow. */
export default function GoogleButton({ to, error }: { to: 'admin' | 'portal'; error?: string | null }) {
  return (
    <div className="mb-5">
      {error && (
        <p className="text-red-600 text-sm mb-4 flex items-start gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-red-500 mt-1.5 shrink-0" /> {error}
        </p>
      )}
      <a
        href={`/auth/google?to=${to}`}
        className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border border-fg/15 bg-bg-2 text-fg text-sm font-medium transition-all hover:border-fg/30 hover:shadow-sm"
      >
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
          <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
        </svg>
        Continue with Google
      </a>
      <div className="flex items-center gap-3 mt-5" aria-hidden>
        <span className="h-px flex-1 bg-fg/10" />
        <span className="mono-font text-[10px] uppercase tracking-[0.2em] text-fg/35">ya</span>
        <span className="h-px flex-1 bg-fg/10" />
      </div>
    </div>
  )
}
