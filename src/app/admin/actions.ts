'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { revalidateTag } from 'next/cache'
import { after } from 'next/server'
import { sbUpsert, sbDelete, sbUploadImage, sbSelectAdmin, sbInsertMany, sbSelectWhere, sbInsert, sbFunction } from '@/lib/supabase'
import type { Client, Ticket, TicketComment } from '@/types/content'
import { notifyStatusChange, notifyTeamReply, recentTelegramChats } from '@/lib/notify'
import { tableWhitelist } from '@/lib/adminSchema'
import { missingDefaults, seedTables } from '@/lib/contentSeed'

import { ADMIN_COOKIE, adminPasswordToken, isValidAdminCookie, sessionCookie } from '@/lib/sessions'

export async function isAdmin(): Promise<boolean> {
  const store = await cookies()
  return isValidAdminCookie(store.get(ADMIN_COOKIE)?.value)
}

export async function login(_prev: { error: string } | undefined, formData: FormData) {
  const pw = process.env.ADMIN_PASSWORD
  if (!pw) return { error: 'ADMIN_PASSWORD env variable set nahi hai.' }
  if (formData.get('password') !== pw) return { error: 'Galat password.' }
  const store = await cookies()
  store.set(ADMIN_COOKIE, adminPasswordToken()!, sessionCookie)
  redirect('/admin')
}

export async function logout() {
  const store = await cookies()
  store.delete(ADMIN_COOKIE)
  redirect('/admin')
}

export async function saveRow(table: string, row: Record<string, unknown>): Promise<string | null> {
  if (!(await isAdmin())) return 'Not authorized'
  if (!tableWhitelist.includes(table)) return 'Unknown collection'
  // First entry in a seeded table: copy the built-in entries in too, so they stay on the site
  if (seedTables.includes(table) && !row.id) {
    const existing = await sbSelectAdmin<Record<string, unknown>>(table)
    if (existing && existing.length === 0) {
      const seedErr = await sbInsertMany(table, missingDefaults(table, []))
      if (seedErr) return seedErr
    }
  }
  // Remember the ticket's old status so the client can be told when it changes
  const before =
    table === 'mbjare_tickets' && typeof row.id === 'string'
      ? (await sbSelectWhere<Ticket>('mbjare_tickets', 'id', row.id))?.[0]
      : undefined

  const err = await sbUpsert(table, row)
  if (!err) revalidateTag('content', 'max')

  if (!err && before && typeof row.status === 'string' && row.status !== before.status) {
    const ticket = { ...before, ...row } as Ticket
    after(async () => {
      const client = await clientOf(ticket.client_id)
      if (client) await notifyStatusChange(ticket, client)
    })
  }
  return err
}

async function clientOf(id: string): Promise<Client | undefined> {
  return (await sbSelectWhere<Client>('mbjare_clients', 'id', id, 'sort.asc'))?.[0]
}

/** Team reply on a ticket → saved in the thread, client gets Telegram + email. */
export async function addAdminComment(
  ticketId: string,
  body: string,
  authorName: string,
): Promise<{ error: string } | { comment: TicketComment }> {
  if (!(await isAdmin())) return { error: 'Not authorized' }
  const text = body.trim().slice(0, 4000)
  if (!text) return { error: 'Message khali hai.' }
  const ticket = (await sbSelectWhere<Ticket>('mbjare_tickets', 'id', ticketId))?.[0]
  if (!ticket) return { error: 'Ticket nahi mila.' }

  const res = await sbInsert<TicketComment>('mbjare_ticket_comments', {
    ticket_id: ticket.id,
    author: 'admin',
    author_name: authorName.trim().slice(0, 60) || 'Mbjare Team',
    body: text,
  })
  if ('error' in res) return { error: res.error }

  const comment = res.data
  after(async () => {
    const client = await clientOf(ticket.client_id)
    if (client) await notifyTeamReply(ticket, client, comment)
  })
  return { comment }
}

/** Send one client their payment reminder on Telegram right now. */
export async function sendDueReminderNow(clientId: string): Promise<{ error: string } | { sent: true }> {
  if (!(await isAdmin())) return { error: 'Not authorized' }
  const res = await sbFunction<{ sent?: boolean; error?: string }>('mbjare-notify', {
    action: 'due-reminder-now',
    client_id: clientId,
  })
  if (!res) return { error: 'Supabase function se connect nahi ho paya.' }
  if (res.error) return { error: res.error }
  return { sent: true }
}

/** People who recently messaged the alerts bot — to fill a client's Telegram chat id. */
export async function findTelegramChats() {
  if (!(await isAdmin())) return { error: 'Not authorized' }
  return recentTelegramChats()
}

/** Copy built-in entries (portfolio / testimonials / FAQs) missing from the table back in. */
export async function importDefaults(table: string): Promise<string | null> {
  if (!(await isAdmin())) return 'Not authorized'
  if (!seedTables.includes(table)) return 'Unknown collection'
  const existing = await sbSelectAdmin<Record<string, unknown>>(table)
  if (!existing) return 'Table read nahi ho payi'
  const err = await sbInsertMany(table, missingDefaults(table, existing))
  if (!err) revalidateTag('content', 'max')
  return err
}

export async function deleteRow(table: string, id: string): Promise<string | null> {
  if (!(await isAdmin())) return 'Not authorized'
  if (!tableWhitelist.includes(table)) return 'Unknown collection'
  const err = await sbDelete(table, id)
  if (!err) revalidateTag('content', 'max')
  return err
}

export async function uploadImage(
  formData: FormData,
): Promise<{ url: string } | { error: string }> {
  if (!(await isAdmin())) return { error: 'Not authorized' }
  const file = formData.get('file')
  if (!(file instanceof File) || file.size === 0) return { error: 'Koi file select nahi hui' }
  if (file.size > 4.5 * 1024 * 1024) return { error: 'File 4.5 MB se badi hai — chhoti image use karo' }
  if (!file.type.startsWith('image/')) return { error: 'Sirf image files upload ho sakti hain' }
  return sbUploadImage(file)
}
