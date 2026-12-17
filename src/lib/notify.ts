/**
 * Ticket notifications — Telegram (admin + client) and email (client).
 * Server-only. Every channel is optional: with its env vars missing it is skipped.
 *
 *   TELEGRAM_BOT_TOKEN      bot from @BotFather
 *   TELEGRAM_ADMIN_CHAT_ID  Mbjare team chat id(s), comma-separated
 *   RESEND_API_KEY          resend.com API key (domain mbjare.com verified there)
 *   EMAIL_FROM              e.g. "Mbjare Support <support@mbjare.com>"
 *
 * Never log a request URL here: the Telegram token is part of it.
 */
import { site } from '@/content/site'
import type { Ticket, TicketComment } from '@/types/content'

const PORTAL_URL = `${site.url}/portal`
const ADMIN_URL = `${site.url}/admin`

export interface NotifyClient {
  name: string
  email?: string | null
  telegram_chat_id?: string | null
}

const esc = (s: unknown) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s)

/* ── Channels ─────────────────────────────────────────────────────── */

export async function telegramSend(chatId: string | null | undefined, html: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  const id = String(chatId ?? '').trim()
  if (!token || !id) return false
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: id, text: html, parse_mode: 'HTML', disable_web_page_preview: true }),
      cache: 'no-store',
    })
    if (!res.ok) console.error(`[notify] telegram failed: ${res.status}`)
    return res.ok
  } catch {
    console.error('[notify] telegram request error')
    return false
  }
}

async function telegramAdmins(html: string) {
  const ids = (process.env.TELEGRAM_ADMIN_CHAT_ID ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  await Promise.all(ids.map((id) => telegramSend(id, html)))
}

export async function sendEmail(to: string | null | undefined, subject: string, html: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY
  const from = process.env.EMAIL_FROM || 'Mbjare Support <support@mbjare.com>'
  if (!key || !to) return false
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, html }),
      cache: 'no-store',
    })
    if (!res.ok) console.error(`[notify] email failed: ${res.status}`)
    return res.ok
  } catch {
    console.error('[notify] email request error')
    return false
  }
}

function emailLayout(heading: string, bodyHtml: string, cta = 'Portal kholein') {
  return `<!doctype html><html><body style="margin:0;background:#f6f3ec;font-family:Arial,Helvetica,sans-serif;color:#1d1b16">
<div style="max-width:560px;margin:0 auto;padding:28px 18px">
  <div style="font-weight:700;font-size:18px;color:#0f766e;margin-bottom:18px">Mbjare InfoTech</div>
  <div style="background:#fffdf8;border:1px solid #e7e1d4;border-radius:14px;padding:24px">
    <h1 style="font-size:18px;margin:0 0 14px">${heading}</h1>
    ${bodyHtml}
    <p style="margin:22px 0 0"><a href="${PORTAL_URL}" style="display:inline-block;background:#0f766e;color:#fffdf8;text-decoration:none;padding:11px 20px;border-radius:999px;font-weight:600;font-size:14px">${cta}</a></p>
  </div>
  <p style="font-size:12px;color:#8a8475;margin-top:16px">Yeh email aapke Mbjare client portal ticket ke baare me hai. Jawab dene ke liye portal me ticket kholein.</p>
</div></body></html>`
}

const p = (s: string) => `<p style="font-size:14px;line-height:1.6;margin:0 0 10px">${s}</p>`
const quote = (s: string) =>
  `<div style="font-size:14px;line-height:1.6;white-space:pre-line;background:#f6f3ec;border-left:3px solid #0f766e;padding:10px 14px;border-radius:8px;margin:0 0 10px">${esc(s)}</div>`

/* ── Events ───────────────────────────────────────────────────────── */

/** Client raised a ticket → team alert + confirmation to the client. */
export async function notifyNewTicket(t: Ticket, c: NotifyClient) {
  const extras = [
    t.links?.length ? `🔗 ${t.links.length} link` : '',
    t.attachments?.length ? `📎 ${t.attachments.length} file` : '',
  ].filter(Boolean).join(' · ')

  await Promise.all([
    telegramAdmins(
      [
        `🆕 <b>Naya ticket #${t.ticket_no}</b> · ${esc(t.request_type)} · <b>${esc(t.priority)}</b>`,
        `👤 ${esc(t.client_name)}`,
        t.project ? `📁 ${esc(t.project)}` : null,
        ``,
        `<b>${esc(t.subject)}</b>`,
        esc(clip(t.description, 500)),
        extras || null,
        ``,
        `<a href="${ADMIN_URL}">Admin me kholein</a>`,
      ].filter((l) => l !== null).join('\n'),
    ),
    telegramSend(
      c.telegram_chat_id,
      `✅ <b>Ticket #${t.ticket_no} mil gaya</b>\n${esc(t.subject)}\n\nMbjare team jald dekhegi. Update yahin milega.\n<a href="${PORTAL_URL}">Portal kholein</a>`,
    ),
    sendEmail(
      c.email,
      `Ticket #${t.ticket_no} mil gaya — ${clip(t.subject, 60)}`,
      emailLayout(
        `Ticket #${t.ticket_no} mil gaya ✅`,
        p(`Namaste ${esc(c.name)},`) +
          p(`Aapka ticket <b>${esc(t.subject)}</b> hamari team tak pahunch gaya hai. Status badalne ya jawab aane par aapko yahin update milega.`),
      ),
    ),
  ])
}

/** Client wrote on a ticket → team alert. */
export async function notifyClientComment(t: Pick<Ticket, 'ticket_no' | 'subject' | 'client_name'>, body: string) {
  await telegramAdmins(
    `💬 <b>Ticket #${t.ticket_no}</b> par client ka message\n👤 ${esc(t.client_name)}\n<b>${esc(t.subject)}</b>\n\n${esc(clip(body, 800))}\n\n<a href="${ADMIN_URL}">Admin me jawab dein</a>`,
  )
}

/** Team replied on a ticket → client gets Telegram + email. */
export async function notifyTeamReply(t: Pick<Ticket, 'ticket_no' | 'subject'>, c: NotifyClient, reply: TicketComment) {
  await Promise.all([
    telegramSend(
      c.telegram_chat_id,
      `💬 <b>Ticket #${t.ticket_no}</b> par Mbjare team ka jawab\n<b>${esc(t.subject)}</b>\n\n${esc(clip(reply.body, 800))}\n\n<a href="${PORTAL_URL}">Portal me reply karein</a>`,
    ),
    sendEmail(
      c.email,
      `Ticket #${t.ticket_no} par jawab — ${clip(t.subject, 60)}`,
      emailLayout(
        `Ticket #${t.ticket_no} par naya jawab`,
        p(`Namaste ${esc(c.name)},`) + p(`<b>${esc(t.subject)}</b> par Mbjare team ne likha:`) + quote(reply.body),
        'Portal me reply karein',
      ),
    ),
  ])
}

const STATUS_LINE: Record<string, string> = {
  Open: '🟡 Ticket dobara Open kiya gaya hai.',
  'In Progress': '🔧 Team ne aapke ticket par kaam shuru kar diya hai.',
  Resolved: '✅ Aapka ticket resolve ho gaya hai.',
}

/** Admin changed the status → client gets Telegram + email. */
export async function notifyStatusChange(t: Ticket, c: NotifyClient) {
  const line = STATUS_LINE[t.status] ?? `Status: ${t.status}`
  const note = t.status === 'Resolved' && t.resolution ? t.resolution : ''
  await Promise.all([
    telegramSend(
      c.telegram_chat_id,
      `<b>Ticket #${t.ticket_no}: ${esc(t.status)}</b>\n${esc(t.subject)}\n\n${line}${note ? `\n\n${esc(clip(note, 600))}` : ''}\n\n<a href="${PORTAL_URL}">Portal kholein</a>`,
    ),
    sendEmail(
      c.email,
      `Ticket #${t.ticket_no}: ${t.status} — ${clip(t.subject, 60)}`,
      emailLayout(
        `Ticket #${t.ticket_no}: ${esc(t.status)}`,
        p(`Namaste ${esc(c.name)},`) + p(`<b>${esc(t.subject)}</b>`) + p(line) + (note ? quote(note) : '') +
          (t.status === 'Resolved' ? p('Agar problem abhi bhi hai to portal me ticket par reply kar dein.') : ''),
      ),
    ),
  ])
}

/** Recent chats that messaged the bot — lets admin pick a client's chat id. */
export async function recentTelegramChats(): Promise<
  { chats: { id: string; name: string; username: string }[] } | { error: string }
> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  if (!token) return { error: 'TELEGRAM_BOT_TOKEN Vercel me set nahi hai.' }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=100`, { cache: 'no-store' })
    if (res.status === 409) return { error: 'Is bot par webhook laga hai — Mbjare alerts ke liye alag bot banayein.' }
    if (!res.ok) return { error: `Telegram se list nahi mili (${res.status}).` }
    const data = (await res.json()) as {
      result?: { message?: { chat?: { id: number; first_name?: string; last_name?: string; title?: string; username?: string } } }[]
    }
    const seen = new Map<string, { id: string; name: string; username: string }>()
    for (const u of data.result ?? []) {
      const ch = u.message?.chat
      if (!ch) continue
      const name = ch.title || [ch.first_name, ch.last_name].filter(Boolean).join(' ')
      seen.set(String(ch.id), { id: String(ch.id), name, username: ch.username ?? '' })
    }
    return { chats: [...seen.values()].reverse() }
  } catch {
    return { error: 'Telegram se connect nahi ho paya.' }
  }
}
