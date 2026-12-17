'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  Plus, Pencil, Trash2, X, Upload, Search, Check, LogOut, ShieldCheck,
  Globe, Package, Briefcase, Star, HelpCircle, Users, LifeBuoy, RotateCcw, Building2, Sparkles, Paperclip, Send, type LucideIcon,
} from 'lucide-react'
import {
  saveRow, deleteRow, logout, uploadImage, importDefaults, addAdminComment, findTelegramChats, sendDueReminderNow,
} from '@/app/admin/actions'
import { readOnlyTypes, type Collection, type Field } from '@/lib/adminSchema'
import type { TicketComment } from '@/types/content'
import TicketThread from '@/components/tickets/TicketThread'
import { formatBytes, type TicketAttachment } from '@/lib/tickets'

type Row = Record<string, unknown> & { id?: string }

const COLLECTION_ICON: Record<string, LucideIcon> = {
  mbjare_services: Globe,
  mbjare_packages: Package,
  mbjare_projects: Briefcase,
  mbjare_logos: Building2,
  mbjare_testimonials: Star,
  mbjare_faqs: HelpCircle,
  mbjare_clients: Users,
  mbjare_tickets: LifeBuoy,
}

const ticketStatusColor: Record<string, string> = {
  Open: 'border-gold/45 text-gold bg-gold/10',
  'In Progress': 'border-accent/45 text-accent bg-accent-soft',
  Resolved: 'border-green-500/45 text-green-600 bg-green-500/10',
}

function getValue(field: Field, row: Row): unknown {
  if (field.parent) {
    const p = row[field.parent]
    return p && typeof p === 'object' ? (p as Record<string, unknown>)[field.subKey!] : undefined
  }
  return row[field.key]
}

function toInput(field: Field, value: unknown): string {
  if (value === null || value === undefined) return ''
  if (field.type === 'lines') return Array.isArray(value) ? (value as string[]).join('\n') : ''
  if (field.type === 'json') return JSON.stringify(value, null, 2)
  if (field.type === 'date') return String(value).slice(0, 10)
  return String(value)
}

function fromInput(field: Field, raw: string): unknown {
  const v = raw.trim()
  if (field.type === 'lines') return v ? v.split('\n').map((l) => l.trim()).filter(Boolean) : []
  if (field.type === 'json') {
    try {
      return v ? JSON.parse(v) : {}
    } catch {
      throw new Error(`"${field.label}" me valid JSON nahi hai`)
    }
  }
  if (field.type === 'number') return v ? Number(v) : 0
  return v || null
}

/** Above this size the upload is re-encoded — Vercel rejects request bodies over ~4.5 MB. */
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024
const MAX_EDGE = 2880

/**
 * Keeps the original file untouched when it already fits (full quality).
 * Only oversized images are downscaled to MAX_EDGE px and saved as
 * high-quality WebP, which stays sharp for website screenshots.
 */
async function prepareImage(file: File): Promise<File> {
  if (file.size <= MAX_UPLOAD_BYTES || file.type === 'image/gif' || file.type === 'image/svg+xml') return file
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  for (const q of [0.95, 0.9, 0.85]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', q))
    if (blob && blob.size <= MAX_UPLOAD_BYTES) {
      return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', { type: 'image/webp' })
    }
  }
  throw new Error('Image bahut badi hai — 4 MB se chhoti image use karo')
}

const LOGO_MAX_EDGE = 1200

/**
 * Logo cleanup: makes the plain background around the logo transparent
 * (flood fill from the edges, so white areas *inside* the logo stay) and
 * trims the empty space, returning a tight transparent PNG.
 */
async function makeTransparentLogo(file: File): Promise<File> {
  if (file.type === 'image/svg+xml' || file.type === 'image/gif') return file
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, LOGO_MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * scale)
  const h = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data

  // Background colour = average of the four corners (skip if already transparent)
  const corners = [0, w - 1, (h - 1) * w, h * w - 1]
  if (corners.some((i) => d[i * 4 + 3] < 250)) return file
  const bg = [0, 1, 2].map((c) => corners.reduce((n, i) => n + d[i * 4 + c], 0) / 4)
  const dist = (i: number) =>
    Math.max(Math.abs(d[i * 4] - bg[0]), Math.abs(d[i * 4 + 1] - bg[1]), Math.abs(d[i * 4 + 2] - bg[2]))

  const HARD = 28 // closer than this → fully transparent
  const SOFT = 70 // up to this → partially transparent (smooth edges)
  const seen = new Uint8Array(w * h)
  const stack: number[] = []
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x)
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1)
  while (stack.length) {
    const i = stack.pop()!
    if (seen[i]) continue
    seen[i] = 1
    const dd = dist(i)
    if (dd >= SOFT) continue
    d[i * 4 + 3] = dd <= HARD ? 0 : Math.round((255 * (dd - HARD)) / (SOFT - HARD))
    if (dd > HARD) continue // edge pixel: keep it, don't spread past it
    const x = i % w
    if (x > 0) stack.push(i - 1)
    if (x < w - 1) stack.push(i + 1)
    if (i >= w) stack.push(i - w)
    if (i < w * (h - 1)) stack.push(i + w)
  }

  // Trim to the visible logo + a small margin
  let minX = w, minY = h, maxX = -1, maxY = -1
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (d[(y * w + x) * 4 + 3] > 16) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
  if (maxX < 0) return file // nothing left — background detection failed
  ctx.putImageData(img, 0, 0)
  const pad = Math.round(Math.max(maxX - minX, maxY - minY) * 0.03)
  minX = Math.max(0, minX - pad)
  minY = Math.max(0, minY - pad)
  maxX = Math.min(w - 1, maxX + pad)
  maxY = Math.min(h - 1, maxY + pad)
  const out = document.createElement('canvas')
  out.width = maxX - minX + 1
  out.height = maxY - minY + 1
  out.getContext('2d')!.drawImage(canvas, minX, minY, out.width, out.height, 0, 0, out.width, out.height)
  const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/png'))
  if (!blob) return file
  return new File([blob], file.name.replace(/\.[^.]+$/, '') + '-logo.png', { type: 'image/png' })
}

function ImageField({ field, initial }: { field: Field; initial: string }) {
  const [url, setUrl] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [clean, setClean] = useState(true)

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setErr('')
    setBusy(true)
    let res: { url: string } | { error: string }
    try {
      const fd = new FormData()
      const src = field.transparent && clean ? await makeTransparentLogo(file) : file
      fd.append('file', await prepareImage(src))
      res = await uploadImage(fd)
    } catch (e) {
      res = { error: (e as Error).message || 'Upload failed' }
    }
    setBusy(false)
    if ('error' in res) setErr(res.error)
    else setUrl(res.url)
  }

  return (
    <div>
      <div className="flex gap-2">
        <input
          name={field.key}
          type="text"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={field.hint ?? 'URL ya upload karo →'}
          className="w-full px-3.5 py-2.5 rounded-xl bg-bg border border-fg/15 text-fg text-sm focus:outline-none focus:border-accent"
        />
        <label className={`btn-ghost !py-2 !px-4 text-xs cursor-pointer shrink-0 ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
          <Upload size={13} /> {busy ? 'Uploading…' : 'Upload'}
          <input type="file" accept="image/*" onChange={onFile} className="hidden" />
        </label>
      </div>
      {field.transparent && (
        <label className="mt-2 flex items-center gap-2 text-xs text-fg/60 cursor-pointer select-none">
          <input type="checkbox" checked={clean} onChange={(e) => setClean(e.target.checked)} className="accent-[var(--accent)]" />
          Upload pe background hatao + khaali jagah kaato
        </label>
      )}
      {err && <p className="text-red-600 text-xs mt-2">{err}</p>}
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt="Preview"
          className={`mt-3 h-20 rounded-lg border border-fg/10 ${field.transparent ? 'object-contain p-1.5' : 'object-cover'}`}
          style={
            field.transparent
              ? { background: 'repeating-conic-gradient(#d4d4d4 0 25%, #fff 0 50%) 0 0 / 14px 14px' }
              : undefined
          }
        />
      )}
    </div>
  )
}

/** Interactive read-only blocks must not sit in a <label> (clicks would jump to its input). */
function FieldWrap({ type, className, children }: { type: Field['type']; className: string; children: React.ReactNode }) {
  return ['thread', 'info', 'files', 'telegram', 'remind'].includes(type) ? (
    <div className={className}>{children}</div>
  ) : (
    <label className={className}>{children}</label>
  )
}

const WIDE: Field['type'][] = ['textarea', 'lines', 'json', 'image', 'files', 'thread', 'info', 'telegram', 'remind']

function RemindButton({ clientId }: { clientId: string }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, start] = useTransition()
  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await sendDueReminderNow(clientId)
            setMsg('error' in res ? { ok: false, text: res.error } : { ok: true, text: 'Reminder Telegram par bhej diya ✓' })
          })
        }
        className="btn-ghost !py-2 !px-4 text-xs disabled:opacity-50"
      >
        <Send size={13} /> {pending ? 'Bhej rahe…' : 'Abhi reminder bhejo'}
      </button>
      <p className="text-fg/40 text-[11px] mt-1.5">
        Saved amount + due date ke hisaab se. Apne aap bhi jata hai: due date se 3 din pehle, 1 din pehle, usi din, aur overdue hone par 1, 3, 7, 14, 21, 28 din baad (subah 10 baje).
      </p>
      {msg && <p className={`text-xs mt-1.5 ${msg.ok ? 'text-green-600' : 'text-red-600'}`}>{msg.text}</p>}
    </div>
  )
}

function InfoView({ lines }: { lines: unknown }) {
  const list = Array.isArray(lines) ? (lines as string[]) : []
  if (list.length === 0) return <p className="text-fg/40 text-sm">—</p>
  return (
    <ul className="rounded-xl bg-bg border border-fg/10 divide-y divide-fg/[0.06] text-sm">
      {list.map((l, i) => (
        <li key={i} className={`px-3.5 py-2 ${i === 0 ? 'font-medium text-fg' : 'text-fg/65 truncate'}`}>
          {l}
        </li>
      ))}
    </ul>
  )
}

/** Chat id input + list of people who recently messaged the alerts bot. */
function TelegramField({ name, initial, hint }: { name: string; initial: string; hint?: string }) {
  const [value, setValue] = useState(initial)
  const [chats, setChats] = useState<{ id: string; name: string; username: string }[] | null>(null)
  const [err, setErr] = useState('')
  const [pending, start] = useTransition()

  const load = () => {
    setErr('')
    start(async () => {
      const res = await findTelegramChats()
      if ('error' in res) setErr(res.error)
      else setChats(res.chats)
    })
  }

  return (
    <div>
      <div className="flex gap-2">
        <input
          name={name}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={hint}
          className="flex-1 px-3.5 py-2.5 rounded-xl bg-bg border border-fg/15 text-fg text-sm mono-font focus:outline-none focus:border-accent"
        />
        <button type="button" onClick={load} disabled={pending} className="btn-ghost !py-2 !px-4 text-xs whitespace-nowrap disabled:opacity-50">
          <Send size={13} /> {pending ? 'Dhoondh rahe…' : 'Bot se ID lao'}
        </button>
      </div>
      {err && <p className="text-red-600 text-xs mt-1.5">{err}</p>}
      {chats && (
        <div className="mt-2 rounded-xl border border-fg/10 bg-bg p-2">
          {chats.length === 0 ? (
            <p className="text-fg/45 text-xs p-1.5">
              Koi message nahi mila. Client se kahein bot ko Telegram par <b>/start</b> bheje, phir dobara dabayein.
            </p>
          ) : (
            <>
              <p className="text-fg/45 text-[11px] px-1.5 pb-1.5">Jisne bot ko message kiya — sahi client chunein:</p>
              {chats.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setValue(c.id)
                    setChats(null)
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left text-sm hover:bg-fg/[0.05]"
                >
                  <span className="truncate text-fg/80">
                    {c.name || 'Unknown'} {c.username && <span className="text-fg/40">@{c.username}</span>}
                  </span>
                  <span className="mono-font text-[11px] text-fg/45">{c.id}</span>
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  )
}

function FilesView({ files }: { files: unknown }) {
  const list = Array.isArray(files) ? (files as TicketAttachment[]) : []
  if (list.length === 0) return <p className="text-fg/40 text-sm">Koi file nahi.</p>
  return (
    <div className="flex flex-wrap gap-2">
      {list.filter((a) => a.type?.startsWith('audio/') && a.url).map((a) => (
        <div key={`play-${a.path}`} className="w-full flex items-center gap-2">
          <span className="text-xs text-fg/50 shrink-0">🎙 Voice note</span>
          <audio controls preload="none" src={a.url} className="h-9 w-full" />
        </div>
      ))}
      {list.map((a) => (
        <a
          key={a.path}
          href={a.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-2 px-3 py-2 rounded-lg bg-bg border border-fg/15 text-sm hover:border-accent transition-colors max-w-full"
        >
          <Paperclip size={13} className="text-fg/40 shrink-0" />
          <span className="truncate text-fg/75">{a.name}</span>
          <span className="mono-font text-[10px] text-fg/40 shrink-0">{formatBytes(a.size)}</span>
        </a>
      ))}
    </div>
  )
}

export default function AdminDashboard({
  collections,
  data,
  missingDefaults = {},
}: {
  collections: Collection[]
  data: Record<string, Row[]>
  /** Per table: built-in entries not yet in the table (shown on site only while table is empty) */
  missingDefaults?: Record<string, string[]>
}) {
  const router = useRouter()
  const [active, setActive] = useState(collections[0].table)
  const [editing, setEditing] = useState<Row | null>(null)
  const [status, setStatus] = useState('')
  const [query, setQuery] = useState('')
  const [now, setNow] = useState<Date | null>(null)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    setNow(new Date())
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  const col = collections.find((c) => c.table === active)!
  const rows = data[active] ?? []
  const totalEntries = collections.reduce((n, c) => n + (data[c.table]?.length ?? 0), 0)

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return rows
    return rows.filter((r) =>
      [col.labelField, 'slug', 'email', 'client_name', 'status', 'ticket_no']
        .map((k) => String(r[k] ?? '').toLowerCase())
        .some((v) => v.includes(q)),
    )
  }, [rows, query, col])

  const submit = (form: FormData) => {
    setStatus('')
    let payload: Row
    try {
      payload = { ...(editing?.id ? { id: editing.id } : {}) }
      for (const f of col.fields) {
        if (readOnlyTypes.includes(f.type)) continue // read-only, keep what's stored
        const val = fromInput(f, String(form.get(f.key) ?? ''))
        if (f.parent) {
          const obj = (payload[f.parent] as Record<string, unknown> | undefined) ?? {}
          obj[f.subKey!] = val ?? ''
          payload[f.parent] = obj
        } else {
          payload[f.key] = val
        }
      }
    } catch (e) {
      setStatus((e as Error).message)
      return
    }
    startTransition(async () => {
      const err = await saveRow(col.table, payload)
      if (err) setStatus(err)
      else {
        setEditing(null)
        setStatus('saved')
        router.refresh()
        setTimeout(() => setStatus(''), 2500)
      }
    })
  }

  const missing = missingDefaults[active] ?? []

  const restoreDefaults = () => {
    setStatus('')
    startTransition(async () => {
      const err = await importDefaults(active)
      if (err) setStatus(err)
      else {
        setStatus('saved')
        router.refresh()
        setTimeout(() => setStatus(''), 2500)
      }
    })
  }

  const remove = (row: Row) => {
    if (!row.id || !confirm(`Delete "${String(row[col.labelField] ?? row.id)}"?`)) return
    startTransition(async () => {
      const err = await deleteRow(col.table, row.id!)
      if (err) setStatus(err)
      else router.refresh()
    })
  }

  return (
    <div className="md:flex min-h-screen">
      {/* Sidebar */}
      <aside className="md:w-64 lg:w-72 shrink-0 md:border-r border-fg/10 p-4 md:p-5 md:h-screen md:sticky md:top-0 md:overflow-y-auto bg-bg-2/40">
        {/* Brand card */}
        <div className="glass-card p-4 flex items-center gap-3 mb-4">
          <div className="brand-icon w-11 h-11 rounded-xl flex items-center justify-center text-white shadow-lg shrink-0">
            <ShieldCheck size={20} />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-fg text-sm truncate leading-tight">Mbjare InfoTech</div>
            <div className="text-xs text-accent font-medium">Content Studio</div>
            <div className="inline-flex items-center gap-1.5 mt-1.5 text-[11px] text-fg/45">
              <span className="w-1.5 h-1.5 rounded-full bg-accent" /> {totalEntries} entries
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex md:flex-col gap-1.5 overflow-x-auto md:overflow-visible pb-1 md:pb-0">
          {collections.map((c) => {
            const Icon = COLLECTION_ICON[c.table] ?? Globe
            const on = active === c.table
            return (
              <button
                key={c.table}
                type="button"
                onClick={() => { setActive(c.table); setEditing(null); setQuery('') }}
                aria-current={on ? 'page' : undefined}
                className={`flex items-center gap-3 px-4 py-2.5 rounded-2xl text-sm font-semibold whitespace-nowrap transition-all shrink-0 md:w-full ${
                  on
                    ? 'brand-icon text-white shadow-[0_10px_24px_-8px_var(--glow)]'
                    : 'text-fg/60 hover:text-fg hover:bg-fg/[0.04]'
                }`}
              >
                <Icon size={17} className={on ? 'text-white' : 'text-fg/45'} />
                {c.title}
                <span className={`ml-auto text-[11px] mono-font px-1.5 py-0.5 rounded-md ${on ? 'bg-white/20 text-white' : 'text-fg/35'}`}>
                  {(data[c.table] ?? []).length}
                </span>
              </button>
            )
          })}
          <a
            href="/admin/garba"
            className="flex items-center gap-3 px-4 py-2.5 rounded-2xl text-sm font-semibold whitespace-nowrap transition-all shrink-0 md:w-full md:mt-3 border border-gold/40 text-fg/80 hover:text-fg hover:bg-gold/10"
          >
            <Sparkles size={17} className="text-gold" />
            गरबा Lucky Draw
          </a>
        </nav>
      </aside>

      {/* Main */}
      <main className="flex-1 min-w-0">
        {/* Header */}
        <header className="sticky top-0 z-30 bg-bg/85 backdrop-blur-xl border-b border-fg/[0.08]">
          <div className="px-5 sm:px-8 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="brand-icon w-11 h-11 rounded-2xl flex items-center justify-center text-white shadow-lg shrink-0">
                {(() => {
                  const Icon = COLLECTION_ICON[col.table] ?? Globe
                  return <Icon size={20} />
                })()}
              </div>
              <div className="min-w-0">
                <h1 className="brand-title display-font text-xl sm:text-2xl font-bold leading-tight">{col.title}</h1>
                <p className="text-fg/50 text-xs sm:text-sm flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                  <span>Content Studio</span>
                  <span className="text-fg/25">•</span>
                  <span className="mono-font tabular-nums">{now ? now.toLocaleDateString('en-IN') : '—'}</span>
                  <span className="text-fg/25 hidden sm:inline">•</span>
                  <span className="mono-font tabular-nums hidden sm:inline">{now ? now.toLocaleTimeString('en-IN') : ''}</span>
                </p>
              </div>
            </div>
            <form action={logout}>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 h-10 rounded-xl border border-fg/15 text-fg/60 text-sm font-medium hover:text-red-600 hover:border-red-400 transition-all"
              >
                <LogOut size={15} /> <span className="hidden sm:inline">Logout</span>
              </button>
            </form>
          </div>
        </header>

        {/* Content */}
        <div className="px-5 sm:px-8 py-6 sm:py-8">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <p className="text-fg/45 text-sm">{shown.length} of {rows.length} shown</p>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-fg/35" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search…"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-bg-2 border border-fg/12 text-fg text-sm shadow-sm focus:outline-none focus:border-accent"
                />
              </div>
              {!col.noCreate && (
                <button
                  type="button"
                  onClick={() => { setEditing({}); setStatus('') }}
                  className="btn-primary !py-2 !px-4 text-sm shrink-0"
                >
                  <Plus size={15} /> <span className="hidden sm:inline">Add</span>
                </button>
              )}
            </div>
          </div>

          {status && status !== 'saved' && <p className="text-sm mb-4 text-red-600">{status}</p>}

          {missing.length > 0 && (
            <div className="glass-card p-4 sm:p-5 mb-5 flex flex-col sm:flex-row sm:items-center gap-4 border-gold/40">
              <div className="flex-1 min-w-0">
                <p className="text-fg text-sm font-semibold">
                  {missing.length} purani {col.title.toLowerCase()} entr{missing.length > 1 ? 'ies' : 'y'} admin list me nahi hai
                </p>
                <p className="text-fg/50 text-xs mt-1 leading-relaxed line-clamp-3">
                  {missing.join(' · ')}.{' '}
                  {rows.length > 0
                    ? 'Ye abhi website par nahi dikh rahi — “Wapas lao” dabao, sab nayi entries ke saath dikhengi.'
                    : 'Pehli entry add karte hi ye apne-aap yahan aa jayengi — ya abhi import karke edit karo.'}
                </p>
              </div>
              <button
                type="button"
                onClick={restoreDefaults}
                disabled={pending}
                className="btn-primary !py-2 !px-4 text-sm shrink-0 disabled:opacity-50"
              >
                <RotateCcw size={14} /> {pending ? 'Importing…' : 'Wapas lao'}
              </button>
            </div>
          )}

          {/* Rows */}
          {shown.length === 0 ? (
            <div className="glass-card p-10 text-center">
              <p className="text-fg/45 text-sm">
                {rows.length === 0
                  ? col.noCreate
                    ? 'Abhi koi ticket nahi aayi.'
                    : 'Abhi koi entry nahi — site checked-in content use kar rahi hai. “Add” se pehli entry banao.'
                  : `“${query}” ke liye kuch nahi mila.`}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 pb-20">
              {shown.map((row) => {
                const isTicket = 'client_name' in row
                return (
                  <div key={String(row.id)} className="glass-card px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4 group">
                    <button
                      type="button"
                      onClick={() => { setEditing(row); setStatus('') }}
                      className="flex items-center gap-3.5 min-w-0 flex-1 text-left"
                    >
                      {isTicket && <span className="mono-font text-[11px] text-fg/35 shrink-0">#{String(row.ticket_no)}</span>}
                      <div className="min-w-0">
                        <span className="text-fg text-sm font-medium truncate block group-hover:text-accent transition-colors">
                          {String(row[col.labelField] ?? '(untitled)')}
                        </span>
                        {'slug' in row && <span className="mono-font text-[10px] text-fg/35">/{String(row.slug)}</span>}
                        {isTicket && <span className="mono-font text-[10px] text-fg/35">{String(row.client_name ?? '')}</span>}
                        {'email' in row && !isTicket && <span className="mono-font text-[10px] text-fg/35">{String(row.email ?? '')}</span>}
                      </div>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      {isTicket && (
                        <span className={`hidden sm:inline mono-font text-[9px] uppercase tracking-[0.15em] px-2.5 py-1 rounded-md border ${ticketStatusColor[String(row.status)] ?? 'border-fg/20 text-fg/50'}`}>
                          {String(row.status)}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => { setEditing(row); setStatus('') }}
                        aria-label="Edit"
                        className="w-9 h-9 flex items-center justify-center rounded-full border border-fg/15 text-fg/55 hover:text-accent hover:border-accent/50 transition-all"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(row)}
                        aria-label="Delete"
                        className="w-9 h-9 flex items-center justify-center rounded-full border border-fg/15 text-fg/55 hover:text-red-600 hover:border-red-400 transition-all"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </main>

      {/* Slide-over editor */}
      {editing !== null && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm fade-in" onClick={() => setEditing(null)} />
          <form action={submit} className="relative w-full max-w-xl h-full bg-bg-2 border-l border-fg/10 overflow-y-auto shadow-2xl drawer-in">
            <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-bg-2/95 backdrop-blur border-b border-fg/10">
              <h2 className="display-font text-lg font-semibold text-fg">
                {editing.id ? 'Edit' : 'New'} · {col.title.replace(/s$/, '')}
              </h2>
              <button type="button" onClick={() => setEditing(null)} aria-label="Close" className="w-9 h-9 flex items-center justify-center rounded-full border border-fg/15 text-fg/50 hover:text-fg transition-all">
                <X size={16} />
              </button>
            </div>
            <div className="px-6 py-6 grid sm:grid-cols-2 gap-5">
              {col.fields.map((f) => (
                <FieldWrap key={f.key} type={f.type} className={`block ${WIDE.includes(f.type) ? 'sm:col-span-2' : ''}`}>
                  <span className="mono-font text-[10px] uppercase tracking-[0.2em] text-fg/45 block mb-1.5">{f.label}</span>
                  {f.type === 'files' ? (
                    <FilesView files={getValue(f, editing)} />
                  ) : f.type === 'thread' ? (
                    editing.id ? (
                      <TicketThread
                        key={editing.id}
                        me="admin"
                        comments={(getValue(f, editing) as TicketComment[] | undefined) ?? []}
                        hint="Send dabate hi client ko Telegram alert jayega (agar Telegram ID juda hai). Ctrl+Enter = send"
                        onSend={async (body) => {
                          const res = await addAdminComment(editing.id!, body, 'Mbjare Team')
                          if (!('error' in res)) router.refresh()
                          return res
                        }}
                      />
                    ) : null
                  ) : f.type === 'remind' ? (
                    editing.id ? <RemindButton clientId={editing.id} /> : <p className="text-fg/40 text-sm">Pehle client save karein.</p>
                  ) : f.type === 'date' ? (
                    <input
                      name={f.key}
                      type="date"
                      defaultValue={toInput(f, getValue(f, editing))}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-bg border border-fg/15 text-fg text-sm focus:outline-none focus:border-accent"
                    />
                  ) : f.type === 'info' ? (
                    <InfoView lines={getValue(f, editing)} />
                  ) : f.type === 'telegram' ? (
                    <TelegramField name={f.key} initial={toInput(f, getValue(f, editing))} hint={f.hint} />
                  ) : f.type === 'image' ? (
                    <ImageField field={f} initial={toInput(f, getValue(f, editing))} />
                  ) : f.type === 'text' || f.type === 'number' ? (
                    <input
                      name={f.key}
                      type={f.type === 'number' ? 'number' : 'text'}
                      defaultValue={toInput(f, getValue(f, editing))}
                      placeholder={f.hint}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-bg border border-fg/15 text-fg text-sm focus:outline-none focus:border-accent"
                    />
                  ) : (
                    <textarea
                      name={f.key}
                      rows={f.type === 'json' ? 5 : 4}
                      defaultValue={toInput(f, getValue(f, editing))}
                      placeholder={f.hint}
                      className={`w-full px-3.5 py-2.5 rounded-xl bg-bg border border-fg/15 text-fg text-sm focus:outline-none focus:border-accent ${f.type === 'json' ? 'mono-font text-xs' : ''}`}
                    />
                  )}
                </FieldWrap>
              ))}
            </div>
            <div className="sticky bottom-0 flex items-center gap-3 px-6 py-4 bg-bg-2/95 backdrop-blur border-t border-fg/10">
              <button type="submit" disabled={pending} className="btn-primary !py-2.5 !px-6 text-sm disabled:opacity-50">
                {pending ? 'Saving…' : 'Save changes'}
              </button>
              <button type="button" onClick={() => setEditing(null)} className="btn-ghost !py-2.5 !px-6 text-sm">
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Saved toast */}
      {status === 'saved' && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-5 py-3 rounded-full bg-fg text-bg-2 text-sm font-medium shadow-2xl fade-in">
          <Check size={15} /> Saved — site 1 second me update
        </div>
      )}
    </div>
  )
}
