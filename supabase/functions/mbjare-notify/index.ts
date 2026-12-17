// mbjare-notify - sends mbjare.com ticket alerts on Telegram.
// Secrets live only here (Supabase -> Edge Functions -> Secrets):
//   MBJARE_TELEGRAM_BOT_TOKEN, MBJARE_TELEGRAM_ADMIN_CHAT_ID
// Callers must send the project's service-role / secret key (checked against
// Supabase Auth). Responses carry counts only - never URLs, tokens or bodies.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts'

type Tg = { chat_id: string; html: string }
type Body =
  | { action: 'send'; telegram?: Tg[]; admin_telegram?: string[] }
  | { action: 'telegram-chats' }
  | { action: 'bot-info' }
  | { action: 'status' }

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

const count = (r: boolean[]) => ({ sent: r.filter(Boolean).length, failed: r.filter((x) => !x).length })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  if (!(await isServerCaller(req))) return json({ error: 'unauthorized' }, 401)

  let body: Body
  try {
    body = await req.json()
  } catch {
    return json({ error: 'bad json' }, 400)
  }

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
