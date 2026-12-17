'use client'

import { useState, useTransition } from 'react'
import { Send, MessageSquare } from 'lucide-react'
import type { TicketComment } from '@/types/content'

function when(d: string) {
  try {
    return new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  } catch {
    return d
  }
}

/**
 * Ticket conversation + reply box. Used by the client portal (me = 'client')
 * and the admin panel (me = 'admin'). Not a <form>: it can sit inside one.
 */
export default function TicketThread({
  comments: initial,
  me,
  onSend,
  hint,
}: {
  comments: TicketComment[]
  me: 'client' | 'admin'
  onSend: (body: string) => Promise<{ error: string } | { comment: TicketComment }>
  hint?: string
}) {
  const [comments, setComments] = useState(initial)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [pending, start] = useTransition()

  const send = () => {
    const body = text.trim()
    if (!body) return
    setError('')
    start(async () => {
      const res = await onSend(body)
      if ('error' in res) setError(res.error)
      else {
        setComments((c) => [...c, res.comment])
        setText('')
      }
    })
  }

  return (
    <div>
      {comments.length === 0 ? (
        <p className="flex items-center gap-2 text-fg/40 text-sm mb-3">
          <MessageSquare size={14} /> Abhi koi message nahi.
        </p>
      ) : (
        <ul className="space-y-2.5 mb-3">
          {comments.map((c) => {
            const mine = c.author === me
            return (
              <li key={c.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm ${
                    mine ? 'bg-accent text-[#fffdf8] rounded-br-md' : 'bg-bg border border-fg/10 text-fg/80 rounded-bl-md'
                  }`}
                >
                  <p className="whitespace-pre-line leading-relaxed break-words">{c.body}</p>
                  <p className={`mono-font text-[10px] mt-1 ${mine ? 'text-[#fffdf8]/70' : 'text-fg/40'}`}>
                    {c.author === 'admin' ? c.author_name || 'Mbjare Team' : c.author_name || 'Client'} · {when(c.created_at)}
                  </p>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <div className="flex items-end gap-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault()
              send()
            }
          }}
          rows={2}
          maxLength={4000}
          placeholder={me === 'admin' ? 'Client ko jawab likhein…' : 'Team ko message likhein…'}
          className="flex-1 px-3.5 py-2.5 rounded-xl bg-bg border border-fg/15 text-fg text-sm resize-y focus:outline-none focus:border-accent"
        />
        <button
          type="button"
          onClick={send}
          disabled={pending || !text.trim()}
          aria-label="Send message"
          className="btn-primary !py-2.5 !px-4 text-sm disabled:opacity-50"
        >
          <Send size={14} /> {pending ? '…' : 'Send'}
        </button>
      </div>
      {hint && !error && <p className="text-fg/40 text-[11px] mt-1.5">{hint}</p>}
      {error && <p className="text-red-600 text-xs mt-1.5">{error}</p>}
    </div>
  )
}
