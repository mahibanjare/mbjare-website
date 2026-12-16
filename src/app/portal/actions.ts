'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import type { Client, Ticket } from '@/types/content'
import { sbSelectWhere, sbInsert, supabaseConfigured } from '@/lib/supabase'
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
  return (await sbSelectWhere<Ticket>('mbjare_tickets', 'client_id', client.id)) ?? []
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
  if (!subject || !description) return { error: 'Subject aur description dono zaroori hain.' }

  const res = await sbInsert('mbjare_tickets', {
    client_id: client.id,
    client_name: `${client.name}${client.company ? ` (${client.company})` : ''}`,
    subject,
    description,
    category,
    priority,
    status: 'Open',
  })
  if ('error' in res) return { error: res.error }
  return { ok: true }
}
