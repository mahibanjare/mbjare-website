/**
 * Ticket notifications — Telegram only (team + client).
 * Server-only. Messages are built here; sending happens in the Supabase Edge
 * Function `mbjare-notify`, which holds the secrets (Supabase → Edge Functions → Secrets):
 *
 *   MBJARE_TELEGRAM_BOT_TOKEN      bot from @BotFather
 *   MBJARE_TELEGRAM_ADMIN_CHAT_ID  Mbjare team chat id(s), comma-separated
 *
 * A channel whose secret is missing is skipped inside the function.
 */
import { site } from '@/content/site'
import { sbFunction } from '@/lib/supabase'
import type { Ticket, TicketComment } from '@/types/content'

const PORTAL_URL = `${site.url}/portal`
const ADMIN_URL = `${site.url}/admin`

export interface NotifyClient {
  name: string
  telegram_chat_id?: string | null
}

const esc = (s: unknown) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s)

/* ── Delivery (via Edge Function) ─────────────────────────────────── */

interface Outbox {
  /** Sent to every chat in MBJARE_TELEGRAM_ADMIN_CHAT_ID */
  team?: string
  client?: NotifyClient
  clientTelegram?: string
}

async function deliver(o: Outbox) {
  const chat = String(o.client?.telegram_chat_id ?? '').trim()
  await sbFunction('mbjare-notify', {
    action: 'send',
    admin_telegram: o.team ? [o.team] : [],
    telegram: chat && o.clientTelegram ? [{ chat_id: chat, html: o.clientTelegram }] : [],
  })
}

/* ── Events ───────────────────────────────────────────────────────── */

/** Client raised a ticket → team alert + confirmation to the client. */
export async function notifyNewTicket(t: Ticket, c: NotifyClient) {
  const voice = (t.attachments ?? []).filter((a) => a.type.startsWith('audio/')).length
  const files = (t.attachments?.length ?? 0) - voice
  const extras = [
    t.links?.length ? `🔗 ${t.links.length} link` : '',
    files ? `📎 ${files} file` : '',
    voice ? `🎙 ${voice} voice note` : '',
  ].filter(Boolean).join(' · ')

  await deliver({
    client: c,
    team: [
      `🆕 <b>Naya ticket #${t.ticket_no}</b> · ${esc(t.request_type)} · <b>${esc(t.priority)}</b>`,
      `👤 ${esc(t.client_name)}`,
      t.project ? `📁 ${esc(t.project)}` : null,
      '',
      `<b>${esc(t.subject)}</b>`,
      esc(clip(t.description, 500)),
      extras || null,
      '',
      `<a href="${ADMIN_URL}">Admin me kholein</a>`,
    ].filter((l) => l !== null).join('\n'),
    clientTelegram: `✅ <b>Ticket #${t.ticket_no} mil gaya</b>\n${esc(t.subject)}\n\nMbjare team jald dekhegi. Update yahin milega.\n<a href="${PORTAL_URL}">Portal kholein</a>`,
  })
}

/** Client wrote on a ticket → team alert. */
export async function notifyClientComment(t: Pick<Ticket, 'ticket_no' | 'subject' | 'client_name'>, body: string) {
  await deliver({
    team: `💬 <b>Ticket #${t.ticket_no}</b> par client ka message\n👤 ${esc(t.client_name)}\n<b>${esc(t.subject)}</b>\n\n${esc(clip(body, 800))}\n\n<a href="${ADMIN_URL}">Admin me jawab dein</a>`,
  })
}

/** Team replied on a ticket → client gets a Telegram message. */
export async function notifyTeamReply(t: Pick<Ticket, 'ticket_no' | 'subject'>, c: NotifyClient, reply: TicketComment) {
  await deliver({
    client: c,
    clientTelegram: `💬 <b>Ticket #${t.ticket_no}</b> par Mbjare team ka jawab\n<b>${esc(t.subject)}</b>\n\n${esc(clip(reply.body, 800))}\n\n<a href="${PORTAL_URL}">Portal me reply karein</a>`,
  })
}

const STATUS_LINE: Record<string, string> = {
  Open: '🟡 Ticket dobara Open kiya gaya hai.',
  'In Progress': '🔧 Team ne aapke ticket par kaam shuru kar diya hai.',
  Resolved: '✅ Aapka ticket resolve ho gaya hai.',
}

/** Admin changed the status → client gets a Telegram message. */
export async function notifyStatusChange(t: Ticket, c: NotifyClient) {
  const line = STATUS_LINE[t.status] ?? `Status: ${t.status}`
  const note = t.status === 'Resolved' && t.resolution ? t.resolution : ''
  await deliver({
    client: c,
    clientTelegram: `<b>Ticket #${t.ticket_no}: ${esc(t.status)}</b>\n${esc(t.subject)}\n\n${line}${note ? `\n\n${esc(clip(note, 600))}` : ''}\n\n<a href="${PORTAL_URL}">Portal kholein</a>`,
  })
}

/** Public @username of the alerts bot (for the "Start the bot" link), or undefined. */
export async function telegramBotUsername(): Promise<string | undefined> {
  const res = await sbFunction<{ username?: string }>('mbjare-notify', { action: 'bot-info' })
  return res?.username || undefined
}

/** Recent chats that messaged the alerts bot — lets admin pick a client's chat id. */
export async function recentTelegramChats(): Promise<
  { chats: { id: string; name: string; username: string }[] } | { error: string }
> {
  const res = await sbFunction<{ chats?: { id: string; name: string; username: string }[]; error?: string }>(
    'mbjare-notify',
    { action: 'telegram-chats' },
  )
  if (!res) return { error: 'Supabase function se connect nahi ho paya.' }
  if (res.error) return { error: res.error }
  return { chats: res.chats ?? [] }
}
