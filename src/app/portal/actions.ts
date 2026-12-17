'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import type { Client, Ticket } from '@/types/content'
import { randomBytes } from 'node:crypto'
import { sbSelectWhere, sbInsert, sbCreateUploadUrl, sbSignedUrls, supabaseConfigured } from '@/lib/supabase'
import {
  TICKET_BUCKET, MAX_FILES, MAX_FILE_BYTES, MAX_LINKS, REQUEST_TYPES, type TicketAttachment,
} from '@/lib/tickets'
import { CLIENT_COOKIE, clientCookieValue, clientIdFromCookie, sessionCookie } from '@/lib/sessions'

interface ClientRow extends Client {
  password: string
}

export async function getClient(): Promise<Client | null> {
  const store = await cookies()
  const id = clientIdFromCookie(store.get(CLIENT_COOKIE)?.value)
  if (!id) return null
  const rows = await sbSelectWhere<ClientRow>('mbjare_clients', 'id', id, 'sort.asc')
  const c = rows?.[0]
  if (!c || !c.active) return null
  return { id: c.id, name: c.name, company: c.company, email: c.email, active: c.active }
}

export async function clientLogin(
  _prev: { error: string } | undefined,
  formData: FormData,
): Promise<{ error: string } | undefined> {
  if (!supabaseConfigured) return { error: 'Portal abhi setup ho raha hai. Thodi der baad try karein.' }
  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  const password = String(formData.get('password') ?? '')
  if (!email || !password) return { error: 'Email aur password dono daalein.' }

  const rows = await sbSelectWhere<ClientRow>('mbjare_clients', 'email', email, 'sort.asc')
  const c = rows?.[0]
  if (!c || c.password !== password || !c.active) return { error: 'Galat email ya password.' }

  const store = await cookies()
  store.set(CLIENT_COOKIE, clientCookieValue(c.id), sessionCookie)
  redirect('/portal')
}

export async function clientLogout() {
  const store = await cookies()
  store.delete(CLIENT_COOKIE)
  redirect('/portal')
}

export async function getMyTickets(): Promise<Ticket[]> {
  const client = await getClient()
  if (!client) return []
  const tickets = (await sbSelectWhere<Ticket>('mbjare_tickets', 'client_id', client.id)) ?? []
  return withSignedAttachments(tickets)
}

/** Attach short-lived download links to every ticket attachment (private bucket). */
async function withSignedAttachments(tickets: Ticket[]): Promise<Ticket[]> {
  const paths = tickets.flatMap((t) => (t.attachments ?? []).map((a) => a.path))
  const urls = await sbSignedUrls(TICKET_BUCKET, paths)
  return tickets.map((t) => ({
    ...t,
    links: t.links ?? [],
    attachments: (t.attachments ?? []).map((a) => ({ ...a, url: urls[a.path] })),
  }))
}

/**
 * Step 1 of attaching files: hand out one-time upload URLs. The browser uploads
 * directly to Supabase Storage, then sends the returned paths with the ticket.
 */
export async function requestUploadSlots(
  files: { name: string; size: number; type: string }[],
): Promise<{ slots: { path: string; uploadUrl: string }[] } | { error: string }> {
  const client = await getClient()
  if (!client) return { error: 'Session expire ho gaya — dobara login karein.' }
  if (files.length > MAX_FILES) return { error: `Ek ticket me max ${MAX_FILES} files.` }
  if (files.some((f) => f.size > MAX_FILE_BYTES)) return { error: 'Har file 10 MB se chhoti honi chahiye.' }

  const slots: { path: string; uploadUrl: string }[] = []
  for (const f of files) {
    const safe = f.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '').slice(-60) || 'file'
    const path = `${client.id}/${Date.now()}-${randomBytes(4).toString('hex')}-${safe}`
    const uploadUrl = await sbCreateUploadUrl(TICKET_BUCKET, path)
    if (!uploadUrl) return { error: 'File upload abhi nahi ho pa raha. Bina file ke ticket bhejein ya thodi der baad try karein.' }
    slots.push({ path, uploadUrl })
  }
  return { slots }
}

function parseLinks(raw: string): string[] | { error: string } {
  const links = raw.split(/\s+/).map((l) => l.trim()).filter(Boolean)
  if (links.length > MAX_LINKS) return { error: `Max ${MAX_LINKS} links.` }
  for (const l of links) {
    try {
      const u = new URL(l)
      if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error()
    } catch {
      return { error: `"${l.slice(0, 40)}" sahi link nahi hai — https:// se shuru hona chahiye.` }
    }
  }
  return links
}

function parseAttachments(raw: string, clientId: string): TicketAttachment[] | { error: string } {
  if (!raw) return []
  try {
    const list = JSON.parse(raw) as TicketAttachment[]
    if (!Array.isArray(list) || list.length > MAX_FILES) throw new Error()
    return list.map((a) => {
      // Only files this client uploaded (their own folder) can be attached
      if (typeof a.path !== 'string' || !a.path.startsWith(`${clientId}/`) || a.path.includes('..')) throw new Error()
      return {
        path: a.path,
        name: String(a.name).slice(0, 120),
        size: Number(a.size) || 0,
        type: String(a.type).slice(0, 80),
      }
    })
  } catch {
    return { error: 'Attachments me dikkat hai — files dobara select karein.' }
  }
}

export async function raiseTicket(
  _prev: { error?: string; ok?: boolean } | undefined,
  formData: FormData,
): Promise<{ error?: string; ok?: boolean }> {
  const client = await getClient()
  if (!client) return { error: 'Session expire ho gaya — dobara login karein.' }

  const subject = String(formData.get('subject') ?? '').trim()
  const description = String(formData.get('description') ?? '').trim()
  const category = String(formData.get('category') ?? 'General').trim()
  const priority = String(formData.get('priority') ?? 'Medium').trim()
  const rawType = String(formData.get('request_type') ?? '').trim()
  const requestType = REQUEST_TYPES.some((t) => t.value === rawType) ? rawType : 'General sawal'
  const project = String(formData.get('project') ?? '').trim().slice(0, 120)
  if (!subject || !description) return { error: 'Subject aur description dono zaroori hain.' }

  const links = parseLinks(String(formData.get('links') ?? ''))
  if ('error' in links) return links
  const attachments = parseAttachments(String(formData.get('attachments') ?? ''), client.id)
  if ('error' in attachments) return attachments

  const res = await sbInsert('mbjare_tickets', {
    client_id: client.id,
    client_name: `${client.name}${client.company ? ` (${client.company})` : ''}`,
    subject,
    description,
    category,
    request_type: requestType,
    project,
    links,
    attachments,
    priority,
    status: 'Open',
  })
  if ('error' in res) return { error: res.error }
  return { ok: true }
}
