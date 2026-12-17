/**
 * Ticket notifications — Telegram (team + client) and email (client).
 * Server-only. Messages are built here; sending happens in the Supabase Edge
 * Function `mbjare-notify`, which holds the secrets (Supabase → Edge Functions → Secrets):
 *
 *   MBJARE_TELEGRAM_BOT_TOKEN      bot from @BotFather
 *   MBJARE_TELEGRAM_ADMIN_CHAT_ID  Mbjare team chat id(s), comma-separated
 *   MBJARE_RESEND_API_KEY          resend.com API key (mbjare.com verified there)
 *   MBJARE_EMAIL_FROM              e.g. "Mbjare Support <support@mbjare.com>"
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
  email?: string | null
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
  clientEmail?: { subject: string; html: string }
}

async function deliver(o: Outbox) {
  const chat = String(o.client?.telegram_chat_id ?? '').trim()
  const to = String(o.client?.email ?? '').trim()
  await sbFunction('mbjare-notify', {
    action: 'send',
    admin_telegram: o.team ? [o.team] : [],
    telegram: chat && o.clientTelegram ? [{ chat_id: chat, html: o.clientTelegram }] : [],
    email: to && o.clientEmail ? [{ to, ...o.clientEmail }] : [],
  })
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
    clientEmail: {
      subject: `Ticket #${t.ticket_no} mil gaya — ${clip(t.subject, 60)}`,
      html: emailLayout(
        `Ticket #${t.ticket_no} mil gaya ✅`,
        p(`Namaste ${esc(c.name)},`) +
          p(`Aapka ticket <b>${esc(t.subject)}</b> hamari team tak pahunch gaya hai. Status badalne ya jawab aane par aapko yahin update milega.`),
      ),
    },
  })
}

/** Client wrote on a ticket → team alert. */
export async function notifyClientComment(t: Pick<Ticket, 'ticket_no' | 'subject' | 'client_name'>, body: string) {
  await deliver({
    team: `💬 <b>Ticket #${t.ticket_no}</b> par client ka message\n👤 ${esc(t.client_name)}\n<b>${esc(t.subject)}</b>\n\n${esc(clip(body, 800))}\n\n<a href="${ADMIN_URL}">Admin me jawab dein</a>`,
  })
}

/** Team replied on a ticket → client gets Telegram + email. */
export async function notifyTeamReply(t: Pick<Ticket, 'ticket_no' | 'subject'>, c: NotifyClient, reply: TicketComment) {
  await deliver({
    client: c,
    clientTelegram: `💬 <b>Ticket #${t.ticket_no}</b> par Mbjare team ka jawab\n<b>${esc(t.subject)}</b>\n\n${esc(clip(reply.body, 800))}\n\n<a href="${PORTAL_URL}">Portal me reply karein</a>`,
    clientEmail: {
      subject: `Ticket #${t.ticket_no} par jawab — ${clip(t.subject, 60)}`,
      html: emailLayout(
        `Ticket #${t.ticket_no} par naya jawab`,
        p(`Namaste ${esc(c.name)},`) + p(`<b>${esc(t.subject)}</b> par Mbjare team ne likha:`) + quote(reply.body),
        'Portal me reply karein',
      ),
    },
  })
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
  await deliver({
    client: c,
    clientTelegram: `<b>Ticket #${t.ticket_no}: ${esc(t.status)}</b>\n${esc(t.subject)}\n\n${line}${note ? `\n\n${esc(clip(note, 600))}` : ''}\n\n<a href="${PORTAL_URL}">Portal kholein</a>`,
    clientEmail: {
      subject: `Ticket #${t.ticket_no}: ${t.status} — ${clip(t.subject, 60)}`,
      html: emailLayout(
        `Ticket #${t.ticket_no}: ${esc(t.status)}`,
        p(`Namaste ${esc(c.name)},`) + p(`<b>${esc(t.subject)}</b>`) + p(line) + (note ? quote(note) : '') +
          (t.status === 'Resolved' ? p('Agar problem abhi bhi hai to portal me ticket par reply kar dein.') : ''),
      ),
    },
  })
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
