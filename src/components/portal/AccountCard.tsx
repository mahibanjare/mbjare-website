import { IndianRupee, CheckCircle2, Send, BellRing } from 'lucide-react'
import type { Client } from '@/types/content'

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

/** Due payment + how the client gets ticket updates. */
export default function AccountCard({ client, botUsername }: { client: Client; botUsername?: string }) {
  const due = Number(client.due_amount) || 0
  const telegramOn = Boolean(client.telegram_chat_id)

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
                {client.due_date && <p className="text-sm text-fg/60">Due date: <b className="text-fg">{client.due_date}</b></p>}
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
