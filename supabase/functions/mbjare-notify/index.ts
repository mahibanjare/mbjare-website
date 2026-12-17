// mbjare-notify - sends mbjare.com ticket alerts on Telegram.
// Secrets live only here (Supabase -> Edge Functions -> Secrets):
//   MBJARE_TELEGRAM_BOT_TOKEN, MBJARE_TELEGRAM_ADMIN_CHAT_ID
// Callers must send the project's service-role / secret key (checked against
// Supabase Auth). Responses carry counts only - never URLs, tokens or bodies.
// Exception: action "due-reminders" (daily pg_cron job) needs no key - it is
// idempotent: each client gets at most one reminder per day, on fixed days only.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts'

type Tg = { chat_id: string; html: string }
type Body =
  | { action: 'send'; telegram?: Tg[]; admin_telegram?: string[] }
  | { action: 'telegram-chats' }
  | { action: 'bot-info' }
  | { action: 'status' }
  | { action: 'due-reminders' }
  | { action: 'due-reminder-now'; client_id: string }

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

async function isServerCaller(req: Request): Promise<boolean> {
  const key = req.headers.get('apikey') ?? ''
  const url = Deno.env.get('SUPABASE_URL')
  if (!key || !url) return false
  // Only service-role / secret keys may list auth users
  const res = await fetch(`${url}/auth/v1/admin/users?per_page=1`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  })
  await res.body?.cancel()
  return res.ok
}

async function telegram(chatId: string, html: string): Promise<boolean> {
  const token = Deno.env.get('MBJARE_TELEGRAM_BOT_TOKEN')
  if (!token || !chatId) return false
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: html, parse_mode: 'HTML', disable_web_page_preview: true }),
    })
    await res.body?.cancel()
    return res.ok
  } catch {
    return false
  }
}

/** Setup check - booleans and counts only, never values. */
async function status() {
  const token = Deno.env.get('MBJARE_TELEGRAM_BOT_TOKEN')
  const admins = (Deno.env.get('MBJARE_TELEGRAM_ADMIN_CHAT_ID') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const out = { token_set: Boolean(token), token_valid: false, bot_username: '', admin_chats: admins.length, admin_chats_reachable: 0 }
  if (!token) return out
  const me = await fetch(`https://api.telegram.org/bot${token}/getMe`)
  if (me.ok) {
    const d = await me.json()
    out.token_valid = Boolean(d.ok)
    out.bot_username = d.result?.username ?? ''
  } else await me.body?.cancel()
  for (const id of admins) {
    const r = await fetch(`https://api.telegram.org/bot${token}/getChat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: id }),
    })
    await r.body?.cancel()
    if (r.ok) out.admin_chats_reachable++
  }
  return out
}

/* ---- Due payment reminders ------------------------------------------- */

const SITE = 'https://mbjare.com'
// Days before (+) / after (-) the due date on which a reminder goes out
const REMIND_DAYS = [3, 1, 0, -1, -3, -7, -14, -21, -28]

type DueClient = {
  id: string
  name: string
  company: string | null
  telegram_chat_id: string | null
  due_amount: number | null
  due_date: string | null
  due_note: string | null
  due_reminders: boolean | null
  due_last_reminder: string | null
}

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const inr = (n: number) => `\u20b9${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const todayIST = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)
const daysLeft = (due: string, today: string) => Math.round((Date.parse(due) - Date.parse(today)) / 86400_000)
const fmtDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

function db(path: string, init: RequestInit = {}) {
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  return fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  })
}

const DUE_COLS = 'id,name,company,telegram_chat_id,due_amount,due_date,due_note,due_reminders,due_last_reminder'

function reminderText(c: DueClient, days: number) {
  const amt = `<b>${inr(Number(c.due_amount))}</b>`
  const when =
    days > 1 ? `${fmtDate(c.due_date!)} tak due hai (${days} din baaki).`
    : days === 1 ? `kal (${fmtDate(c.due_date!)}) due hai.`
    : days === 0 ? `<b>aaj</b> due hai.`
    : `${fmtDate(c.due_date!)} ko due tha - <b>${-days} din se baaki</b> hai.`
  return [
    days < 0 ? '\u26a0\ufe0f <b>Payment reminder</b>' : '\ud83d\udd14 <b>Payment reminder</b>',
    '',
    `Namaste ${esc(c.name)}, ${amt} ka payment ${when}`,
    c.due_note ? `\n${esc(c.due_note)}` : '',
    '',
    'Payment ho gaya ho to is message ko ignore karein. Koi sawal ho to portal me ticket raise karein.',
    `<a href="${SITE}/portal">Portal kholein</a>`,
  ].join('\n')
}

async function remind(c: DueClient, days: number, today: string): Promise<boolean> {
  const ok = await telegram(String(c.telegram_chat_id ?? ''), reminderText(c, days))
  if (ok) {
    const r = await db(`mbjare_clients?id=eq.${encodeURIComponent(c.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ due_last_reminder: today }),
    })
    await r.body?.cancel()
  }
  return ok
}

async function dueReminders() {
  const today = todayIST()
  const res = await db(`mbjare_clients?select=${DUE_COLS}&active=eq.true&due_amount=gt.0&due_date=not.is.null`)
  if (!res.ok) {
    await res.body?.cancel()
    return { error: `clients read failed (${res.status})` }
  }
  const rows = (await res.json()) as DueClient[]
  const sent: string[] = []
  const noTg: string[] = []
  const failed: string[] = []
  for (const c of rows) {
    if (c.due_reminders === false || c.due_last_reminder === today) continue
    const days = daysLeft(c.due_date!, today)
    if (!REMIND_DAYS.includes(days)) continue
    const label = `${esc(c.company || c.name)} - ${inr(Number(c.due_amount))} (${days >= 0 ? `${days} din baaki` : `${-days} din overdue`})`
    if (!c.telegram_chat_id) noTg.push(label)
    else if (await remind(c, days, today)) sent.push(label)
    else failed.push(label)
  }
  const overdue = rows.filter((c) => daysLeft(c.due_date!, today) < 0)
  const overdueTotal = overdue.reduce((n, c) => n + Number(c.due_amount), 0)
  if (sent.length || noTg.length || failed.length) {
    const admins = (Deno.env.get('MBJARE_TELEGRAM_ADMIN_CHAT_ID') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    const msg = [
      '\ud83d\udcb0 <b>Payment reminders - aaj</b>',
      ...sent.map((l) => `\u2705 ${l}`),
      ...noTg.map((l) => `\u26a0\ufe0f ${l} - Telegram ID nahi, khud call karein`),
      ...failed.map((l) => `\u274c ${l} - Telegram par nahi gaya`),
      overdue.length ? `\nKul overdue: ${overdue.length} client, ${inr(overdueTotal)}` : '',
      `<a href="${SITE}/admin">Admin kholein</a>`,
    ].join('\n')
    await Promise.all(admins.map((id) => telegram(id, msg)))
  }
  return { checked: rows.length, sent: sent.length, no_telegram: noTg.length, failed: failed.length }
}

/** Admin pressed "send now": remind one client regardless of the schedule. */
async function dueReminderNow(clientId: string) {
  const res = await db(`mbjare_clients?select=${DUE_COLS}&id=eq.${encodeURIComponent(clientId)}`)
  if (!res.ok) {
    await res.body?.cancel()
    return { error: 'Client read nahi hua.' }
  }
  const c = ((await res.json()) as DueClient[])[0]
  if (!c) return { error: 'Client nahi mila.' }
  if (!(Number(c.due_amount) > 0)) return { error: 'Is client ka koi due amount nahi hai.' }
  if (!c.due_date) return { error: 'Pehle due date bharein aur Save karein.' }
  if (!c.telegram_chat_id) return { error: 'Is client ka Telegram ID nahi juda hai.' }
  const ok = await remind(c, daysLeft(c.due_date, todayIST()), todayIST())
  return ok ? { sent: true } : { error: 'Telegram par nahi gaya - client ne bot block to nahi kiya?' }
}

const count = (r: boolean[]) => ({ sent: r.filter(Boolean).length, failed: r.filter((x) => !x).length })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405)

  let body: Body
  try {
    body = await req.json()
  } catch {
    return json({ error: 'bad json' }, 400)
  }

  // Daily cron job - safe without a key (once per client per day, fixed days only)
  if (body.action === 'due-reminders') return json(await dueReminders())

  if (!(await isServerCaller(req))) return json({ error: 'unauthorized' }, 401)

  if (body.action === 'due-reminder-now') return json(await dueReminderNow(String(body.client_id ?? '')))

  if (body.action === 'status') return json(await status())

  if (body.action === 'bot-info') {
    const token = Deno.env.get('MBJARE_TELEGRAM_BOT_TOKEN')
    if (!token) return json({})
    const res = await fetch(`https://api.telegram.org/bot${token}/getMe`)
    if (!res.ok) {
      await res.body?.cancel()
      return json({})
    }
    const data = await res.json()
    return json({ username: data.result?.username ?? '' })
  }

  if (body.action === 'telegram-chats') {
    const token = Deno.env.get('MBJARE_TELEGRAM_BOT_TOKEN')
    if (!token) return json({ error: 'MBJARE_TELEGRAM_BOT_TOKEN Supabase secret me set nahi hai.' })
    const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=100`)
    if (res.status === 409) {
      await res.body?.cancel()
      return json({ error: 'Is bot par webhook laga hai - Mbjare alerts ke liye alag bot banayein.' })
    }
    if (!res.ok) {
      await res.body?.cancel()
      return json({ error: `Telegram se list nahi mili (${res.status}).` })
    }
    const data = await res.json()
    const seen = new Map<string, { id: string; name: string; username: string }>()
    for (const u of data.result ?? []) {
      const ch = u.message?.chat
      if (!ch) continue
      const name = ch.title || [ch.first_name, ch.last_name].filter(Boolean).join(' ')
      seen.set(String(ch.id), { id: String(ch.id), name, username: ch.username ?? '' })
    }
    return json({ chats: [...seen.values()].reverse() })
  }

  if (body.action === 'send') {
    const admins = (Deno.env.get('MBJARE_TELEGRAM_ADMIN_CHAT_ID') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    const tg = [
      ...(body.telegram ?? []).slice(0, 10),
      ...admins.flatMap((id) => (body.admin_telegram ?? []).slice(0, 5).map((html) => ({ chat_id: id, html }))),
    ]
    const t = await Promise.all(tg.map((m) => telegram(String(m.chat_id), String(m.html))))
    return json({ telegram: count(t) })
  }

  return json({ error: 'unknown action' }, 400)
})
