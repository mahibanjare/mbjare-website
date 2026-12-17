'use client'

import { useEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'

/* Minimal typings for the Web Speech API (Chrome / Edge / Android / Safari) */
interface SpeechResult {
  isFinal: boolean
  0: { transcript: string }
}
interface SpeechEvent {
  resultIndex: number
  results: ArrayLike<SpeechResult>
}
interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: SpeechEvent) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}
type RecognitionCtor = new () => Recognition

function getCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

const LANGS = [
  { code: 'hi-IN', label: 'हिंदी' },
  { code: 'en-IN', label: 'English' },
] as const

/**
 * Speak-to-type. Every finished sentence is APPENDED to whatever is already in
 * the box (typed or spoken earlier) — nothing gets overwritten.
 */
export default function DictationButton({
  value,
  onChange,
  disabled,
  onListeningChange,
}: {
  value: string
  onChange: (next: string) => void
  disabled?: boolean
  onListeningChange?: (on: boolean) => void
}) {
  const [supported, setSupported] = useState(true)
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')
  const [lang, setLang] = useState<string>('hi-IN')

  const recRef = useRef<Recognition | null>(null)
  const wantRef = useRef(false)
  // Always append to the LATEST text, even if the user typed while speaking
  const valueRef = useRef(value)
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    valueRef.current = value
    onChangeRef.current = onChange
  })

  useEffect(() => {
    if (!getCtor()) setSupported(false) // eslint-disable-line react-hooks/set-state-in-effect -- browser-only check
    return () => {
      wantRef.current = false
      recRef.current?.stop()
    }
  }, [])

  const setOn = (on: boolean) => {
    setListening(on)
    onListeningChange?.(on)
  }

  const append = (text: string) => {
    const t = text.trim()
    if (!t) return
    const cur = valueRef.current
    const next = cur && !/\s$/.test(cur) ? `${cur} ${t}` : `${cur}${t}`
    valueRef.current = next
    onChangeRef.current(next)
  }

  const start = () => {
    const Ctor = getCtor()
    if (!Ctor) return
    setError('')
    // Android Chrome repeats text in continuous mode → one sentence per session, auto-restart
    const mobile = /Android|iPhone|iPad/i.test(navigator.userAgent)
    const rec = new Ctor()
    rec.lang = lang
    rec.continuous = !mobile
    rec.interimResults = true

    rec.onresult = (e) => {
      let live = ''
      if (mobile) {
        const last = e.results[e.results.length - 1]
        if (last.isFinal) append(last[0].transcript)
        else live = last[0].transcript
      } else {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i]
          if (r.isFinal) append(r[0].transcript)
          else live += r[0].transcript
        }
      }
      setInterim(live)
    }
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        setError('Mic ki permission nahi mili — browser me mic allow karein.')
        wantRef.current = false
      } else if (e.error === 'network') {
        setError('Internet slow hai — dobara try karein.')
        wantRef.current = false
      }
      // 'no-speech' / 'aborted': just restart via onend
    }
    rec.onend = () => {
      setInterim('')
      if (wantRef.current) {
        try {
          rec.start()
          return
        } catch {
          /* fall through */
        }
      }
      setOn(false)
    }

    recRef.current = rec
    wantRef.current = true
    try {
      rec.start()
      setOn(true)
    } catch {
      setError('Mic start nahi hua — dobara dabayein.')
    }
  }

  const stop = () => {
    wantRef.current = false
    recRef.current?.stop()
    setOn(false)
  }

  if (!supported) {
    return (
      <p className="text-fg/40 text-[11px]">
        Bolkar likhna is browser me nahi chalta — Chrome / Edge use karein, ya voice note record karein.
      </p>
    )
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={listening ? stop : start}
          disabled={disabled && !listening}
          aria-pressed={listening}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold transition-all disabled:opacity-40 ${
            listening
              ? 'bg-red-500 text-white shadow-[0_0_0_4px_rgba(239,68,68,0.18)] animate-pulse'
              : 'bg-accent text-[#fffdf8] hover:opacity-90'
          }`}
        >
          {listening ? <Square size={12} fill="currentColor" /> : <Mic size={14} />}
          {listening ? 'Rokein' : 'Bolkar likhein'}
        </button>
        <div className="flex rounded-full border border-fg/15 p-0.5" role="group" aria-label="Bolne ki bhasha">
          {LANGS.map((l) => (
            <button
              key={l.code}
              type="button"
              disabled={listening}
              onClick={() => setLang(l.code)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                lang === l.code ? 'bg-fg/10 text-fg' : 'text-fg/45 hover:text-fg'
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>
      {listening && (
        <p className="mt-1.5 text-[12px] text-fg/55">
          <span className="text-red-500 font-medium">● Sun rahe hain…</span> {interim}
        </p>
      )}
      {error && <p className="mt-1.5 text-[12px] text-red-600">{error}</p>}
    </div>
  )
}
