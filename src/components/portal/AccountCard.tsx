import { IndianRupee, CheckCircle2, Send, BellRing } from 'lucide-react'
import type { Client } from '@/types/content'

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

/** "2026-12-31" → { label: "31 Dec 2026", days: days left (negative = overdue) } in IST */
function dueInfo(d?: string | null) {
  if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return d ? { label: d, days: null } : null
  const due = Date.parse(`${d.slice(0, 10)}T00:00:00Z`)
  const today = Date.parse(`${new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)}T00:00:00Z`)
  const label = new Date(due).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  return { label, days: Math.round((due - today) / 86400_000) }
}

/** Due payment + how the client gets ticket updates. */
export default function AccountCard({ client, botUsername }: { client: Client; botUsername?: string }) {
  const due = Number(client.due_amount) || 0
  const telegramOn = Boolean(client.telegram_chat_id)
  const info = dueInfo(client.due_date)

  return (
    <div className="grid lg:grid-cols-3 gap-4 sm:gap-5 mb-6">
      {/* Payment */}
      <div className={`glass-card p-5 sm:p-6 lg:col-span-2 ${due > 0 ? 'border-gold/40' : ''}`}>
        <div className="flex items-start gap-4">
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-lg shrink-0 ${
              due > 0 ? 'bg-gradient-to-br from-[var(--gold-b)] to-[var(--gold)]' : 'bg-gradient-to-br from-emerald-500 to-green-600'
            }`}
          >
            {due > 0 ? <IndianRupee size={22} /> : <CheckCircle2 size={22} />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-fg/50 text-sm mb-1">Due payment</div>
            {due > 0 ? (
              <>
                <div className="display-font text-3xl font-bold text-fg leading-none mb-2">{inr(due)}</div>
                {info && (
                  <p className="text-sm text-fg/60 flex flex-wrap items-center gap-2">
                    Due date: <b className="text-fg">{info.label}</b>
                    {info.days !== null && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          info.days < 0
                            ? 'bg-red-500/10 text-red-600'
                            : info.days <= 3
                              ? 'bg-gold/15 text-gold'
                              : 'bg-fg/[0.06] text-fg/60'
                        }`}
                      >
                        {info.days < 0 ? `${-info.days} din overdue` : info.days === 0 ? 'Aaj due' : `${info.days} din baaki`}
                      </span>
                    )}
                  </p>
                )}
                {client.due_note && <p className="text-sm text-fg/60 mt-1 whitespace-pre-line">{client.due_note}</p>}
              </>
            ) : (
              <div className="display-font text-xl font-semibold text-fg">Koi payment baaki nahi ✓</div>
            )}
          </div>
        </div>
      </div>

      {/* Alerts */}
      <div className="glass-card p-5 sm:p-6">
        <div className="flex items-center gap-2 text-fg/50 text-sm mb-3">
          <BellRing size={15} /> Ticket updates
        </div>
        <ul className="space-y-2 text-sm">
          <li className="flex items-center justify-between gap-3">
            <span className="text-fg/70">Portal (yahin)</span>
            <span className="text-green-600 font-medium">On</span>
          </li>
          <li className="flex items-center justify-between gap-3">
            <span className="text-fg/70">Telegram</span>
            <span className={telegramOn ? 'text-green-600 font-medium' : 'text-fg/40'}>{telegramOn ? 'On' : 'Off'}</span>
          </li>
        </ul>
        {!telegramOn && botUsername && (
          <a
            href={`https://t.me/${botUsername}?start=portal`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:text-fg transition-colors"
          >
            <Send size={12} /> Telegram par bot ko Start karein, phir Mbjare team ko batayein
          </a>
        )}
      </div>
    </div>
  )
}
