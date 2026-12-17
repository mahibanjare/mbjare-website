'use client'

import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Send, CheckCircle2, Paperclip, X, FileText, Link2, Mic } from 'lucide-react'
import DictationButton from './DictationButton'
import VoiceRecorder from './VoiceRecorder'
import { raiseTicket, requestUploadSlots } from '@/app/portal/actions'
import {
  REQUEST_TYPES, MAX_FILES, MAX_FILE_BYTES, MAX_LINKS, ACCEPTED_FILES, formatBytes, type TicketAttachment,
} from '@/lib/tickets'

const PRIORITIES = [
  { value: 'Low', dot: 'bg-fg/40' },
  { value: 'Medium', dot: 'bg-gold' },
  { value: 'High', dot: 'bg-red-500' },
] as const

const label = 'mono-font text-[10px] uppercase tracking-[0.2em] text-fg/45 block mb-1.5'
const input =
  'w-full px-3.5 py-2.5 rounded-xl bg-bg border border-fg/15 text-fg text-sm transition-colors focus:outline-none focus:border-accent'

export default function RaiseTicketForm({
  categories,
  projects = [],
  onSuccess,
}: {
  categories: string[]
  /** Projects this client used before — offered as suggestions */
  projects?: string[]
  onSuccess?: () => void
}) {
  const [state, action, pending] = useActionState(raiseTicket, undefined)
  const [priority, setPriority] = useState('Medium')
  const [type, setType] = useState<string>(REQUEST_TYPES[0].value)
  const [files, setFiles] = useState<File[]>([])
  const [uploading, setUploading] = useState(false)
  const [fileError, setFileError] = useState('')
  const [details, setDetails] = useState('')
  const [listening, setListening] = useState(false)
  const [recording, setRecording] = useState(false)
  const previews = useMemo(
    () => files.map((f) => (f.type.startsWith('audio/') ? URL.createObjectURL(f) : '')),
    [files],
  )
  useEffect(() => () => previews.forEach((u) => u && URL.revokeObjectURL(u)), [previews])
  const formRef = useRef<HTMLFormElement>(null)
  const router = useRouter()

  const hint = REQUEST_TYPES.find((t) => t.value === type)?.hint ?? ''
  const busy = pending || uploading

  useEffect(() => {
    if (state?.ok) {
      formRef.current?.reset()
      setPriority('Medium')
      setType(REQUEST_TYPES[0].value)
      setFiles([])
      setDetails('')
      router.refresh()
      const t = setTimeout(() => onSuccess?.(), 900)
      return () => clearTimeout(t)
    }
  }, [state, router, onSuccess])

  const addFiles = (list: FileList | File[] | null) => {
    setFileError('')
    const picked = Array.from(list ?? [])
    const tooBig = picked.find((f) => f.size > MAX_FILE_BYTES)
    if (tooBig) setFileError(`"${tooBig.name}" 10 MB se badi hai.`)
    const next = [...files, ...picked.filter((f) => f.size <= MAX_FILE_BYTES)]
    if (next.length > MAX_FILES) setFileError(`Max ${MAX_FILES} files.`)
    setFiles(next.slice(0, MAX_FILES))
  }

  // Upload files straight to storage first, then submit the ticket with their paths
  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (listening || recording) {
      setFileError('Pehle mic / recording band karein, phir submit karein.')
      return
    }
    setFileError('')
    const fd = new FormData(e.currentTarget)
    let attachments: TicketAttachment[] = []

    if (files.length > 0) {
      setUploading(true)
      try {
        const res = await requestUploadSlots(files.map((f) => ({ name: f.name, size: f.size, type: f.type })))
        if ('error' in res) throw new Error(res.error)
        await Promise.all(
          res.slots.map(async (slot, i) => {
            const up = await fetch(slot.uploadUrl, {
              method: 'PUT',
              headers: { 'Content-Type': files[i].type || 'application/octet-stream' },
              body: files[i],
            })
            if (!up.ok) throw new Error(`"${files[i].name}" upload nahi hui — dobara try karein.`)
          }),
        )
        attachments = res.slots.map((slot, i) => ({
          path: slot.path,
          name: files[i].name,
          size: files[i].size,
          type: files[i].type,
        }))
      } catch (err) {
        setFileError((err as Error).message || 'Upload failed')
        setUploading(false)
        return
      }
      setUploading(false)
    }

    fd.set('attachments', JSON.stringify(attachments))
    startTransition(() => action(fd))
  }

  return (
    <div className="glass-card p-6 sm:p-7 max-w-2xl">
      <div className="mb-6">
        <h2 className="display-font text-xl font-semibold text-fg">Naya ticket raise karein</h2>
        <p className="text-fg/45 text-sm mt-1">Jitni detail denge, utni jaldi resolve hoga.</p>
      </div>

      <form ref={formRef} onSubmit={onSubmit}>
        <input type="hidden" name="priority" value={priority} />
        <input type="hidden" name="request_type" value={type} />

        {/* Request type */}
        <div className="mb-5">
          <span className={label}>Kis cheez me help chahiye?</span>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {REQUEST_TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => setType(t.value)}
                aria-pressed={type === t.value}
                className={`px-3 py-2.5 rounded-xl text-[13px] font-medium text-left transition-all border ${
                  type === t.value
                    ? 'bg-accent text-[#fffdf8] border-accent shadow-[var(--sh)]'
                    : 'bg-bg border-fg/15 text-fg/65 hover:text-fg hover:border-fg/30'
                }`}
              >
                {t.value}
              </button>
            ))}
          </div>
        </div>

        {/* Subject */}
        <label className="block mb-4">
          <span className={label}>Subject</span>
          <input name="subject" required maxLength={150} placeholder="Ek line me apni baat" className={input} />
        </label>

        <div className="grid sm:grid-cols-2 gap-4 mb-4">
          {/* Project */}
          <label className="block">
            <span className={label}>Kaunsa project?</span>
            <input
              name="project"
              list="portal-projects"
              maxLength={120}
              placeholder="e.g. website, billing app…"
              className={input}
            />
            <datalist id="portal-projects">
              {projects.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </label>

          {/* Category */}
          <label className="block">
            <span className={label}>Related service</span>
            <select name="category" className={input}>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>

        {/* Priority — segmented control */}
        <div className="mb-4">
          <span className={label}>Priority</span>
          <div className="flex gap-1.5 p-1 rounded-xl bg-bg border border-fg/15">
            {PRIORITIES.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setPriority(p.value)}
                className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium transition-all ${
                  priority === p.value
                    ? 'bg-accent text-[#fffdf8] shadow-[var(--sh)]'
                    : 'text-fg/55 hover:text-fg'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${priority === p.value ? 'bg-[#fffdf8]' : p.dot}`} />
                {p.value}
              </button>
            ))}
          </div>
        </div>

        {/* Details */}
        <div className="mb-4">
          <label htmlFor="ticket-details" className={label}>Details</label>
          <textarea
            id="ticket-details"
            name="description"
            required={!files.some((f) => f.type.startsWith('audio/'))}
            rows={5}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder={hint}
            className={`${input} resize-y ${listening ? '!border-red-400' : ''}`}
          />
          <div className="mt-2 flex flex-wrap items-start gap-x-4 gap-y-2">
            <DictationButton value={details} onChange={setDetails} disabled={recording} onListeningChange={setListening} />
            <VoiceRecorder
              disabled={listening || files.length >= MAX_FILES}
              onRecordingChange={setRecording}
              onRecorded={(f) => addFiles([f])}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-fg/40">
            Bolkar likhein = aapki awaaz text ban kar upar jud jayegi. Voice note = awaaz recording ticket ke saath jayegi.
          </p>
        </div>

        {/* Links */}
        <label className="block mb-4">
          <span className={`${label} flex items-center gap-1.5`}>
            <Link2 size={12} /> Links (optional, max {MAX_LINKS})
          </span>
          <textarea
            name="links"
            rows={2}
            placeholder={'https://aapki-website.com/page-jaha-problem-hai\nek line me ek link'}
            className={`${input} resize-y mono-font text-xs`}
          />
        </label>

        {/* Attachments */}
        <div className="mb-5">
          <span className={`${label} flex items-center gap-1.5`}>
            <Paperclip size={12} /> Attachments (screenshot, video, PDF… max {MAX_FILES}, 10 MB each)
          </span>
          <label
            className={`flex items-center justify-center gap-2 px-4 py-4 rounded-xl border border-dashed border-fg/25 text-sm text-fg/55 cursor-pointer transition-colors hover:border-accent hover:text-fg ${
              files.length >= MAX_FILES ? 'opacity-50 pointer-events-none' : ''
            }`}
          >
            <Paperclip size={15} /> Files choose karein
            <input
              type="file"
              multiple
              accept={ACCEPTED_FILES}
              onChange={(e) => {
                addFiles(e.target.files)
                e.target.value = ''
              }}
              className="hidden"
            />
          </label>
          {files.length > 0 && (
            <ul className="mt-2.5 space-y-1.5">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex flex-wrap items-center gap-2.5 px-3 py-2 rounded-lg bg-bg border border-fg/10 text-sm">
                  {f.type.startsWith('audio/') ? (
                    <Mic size={14} className="text-accent shrink-0" />
                  ) : (
                    <FileText size={14} className="text-fg/40 shrink-0" />
                  )}
                  <span className="truncate text-fg/75 flex-1 min-w-[120px]">{f.name}</span>
                  {previews[i] && <audio controls src={previews[i]} className="h-8 max-w-[220px]" />}
                  <span className="mono-font text-[10px] text-fg/40 shrink-0">{formatBytes(f.size)}</span>
                  <button
                    type="button"
                    onClick={() => setFiles(files.filter((_, j) => j !== i))}
                    aria-label={`Remove ${f.name}`}
                    className="text-fg/35 hover:text-red-600 transition-colors"
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {fileError && <p className="text-red-600 text-xs mt-2">{fileError}</p>}
        </div>

        {state?.error && (
          <p className="text-red-600 text-sm mb-4 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500" /> {state.error}
          </p>
        )}
        {state?.ok && (
          <p className="text-green-600 text-sm mb-4 flex items-center gap-2 font-medium">
            <CheckCircle2 size={15} /> Ticket raise ho gaya ✓ Team jald dekhegi…
          </p>
        )}

        <button type="submit" disabled={busy} className="btn-primary disabled:opacity-50">
          <Send size={15} /> {uploading ? 'Files upload ho rahi hain…' : pending ? 'Bhej rahe hain…' : 'Submit Ticket'}
        </button>
      </form>
    </div>
  )
}
