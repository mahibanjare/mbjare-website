'use client'

import { useEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'

const MAX_SECONDS = 5 * 60

function pickMime(): string {
  if (typeof MediaRecorder === 'undefined') return ''
  for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
    if (MediaRecorder.isTypeSupported(m)) return m
  }
  return ''
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** Records a voice note (max 5 min) and hands it over as a File to attach. */
export default function VoiceRecorder({
  onRecorded,
  disabled,
  onRecordingChange,
}: {
  onRecorded: (file: File) => void
  disabled?: boolean
  onRecordingChange?: (on: boolean) => void
}) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState('')
  const recRef = useRef<MediaRecorder | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(
    () => () => {
      if (timerRef.current) clearInterval(timerRef.current)
      if (recRef.current?.state === 'recording') recRef.current.stop()
    },
    [],
  )

  const setOn = (on: boolean) => {
    setRecording(on)
    onRecordingChange?.(on)
  }

  const start = async () => {
    setError('')
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Is browser me recording nahi chalti.')
      return
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      setError('Mic ki permission nahi mili — browser me mic allow karein.')
      return
    }
    const mime = pickMime()
    const rec = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 48000 }) : new MediaRecorder(stream)
    const chunks: BlobPart[] = []
    rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data)
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop())
      if (timerRef.current) clearInterval(timerRef.current)
      setOn(false)
      const type = (rec.mimeType || mime || 'audio/webm').split(';')[0]
      const blob = new Blob(chunks, { type })
      if (blob.size < 1000) return // too short / empty
      const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm'
      const stamp = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }).replace(/[^0-9]/g, '')
      onRecorded(new File([blob], `voice-note-${stamp}.${ext}`, { type }))
    }
    recRef.current = rec
    rec.start(1000)
    setSeconds(0)
    setOn(true)
    timerRef.current = setInterval(() => {
      setSeconds((s) => {
        if (s + 1 >= MAX_SECONDS) rec.stop()
        return s + 1
      })
    }, 1000)
  }

  const stop = () => recRef.current?.state === 'recording' && recRef.current.stop()

  return (
    <div>
      <button
        type="button"
        onClick={recording ? stop : start}
        disabled={disabled && !recording}
        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold border transition-all disabled:opacity-40 ${
          recording
            ? 'bg-red-500 border-red-500 text-white animate-pulse'
            : 'border-fg/20 text-fg/70 hover:border-accent hover:text-fg'
        }`}
      >
        {recording ? <Square size={12} fill="currentColor" /> : <Mic size={14} />}
        {recording ? `Recording ${mmss(seconds)} · Rokein` : 'Voice note record karein'}
      </button>
      {error && <p className="mt-1.5 text-[12px] text-red-600">{error}</p>}
    </div>
  )
}
