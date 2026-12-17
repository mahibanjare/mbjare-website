-- Ek baar run karo: ticket comments + client details (Telegram, phone, due payment).
-- Supabase → SQL Editor → paste → Run. (Purane data par koi asar nahi.)

alter table mbjare_clients
  add column if not exists phone text default '',
  add column if not exists telegram_chat_id text default '',   -- client ko Telegram alert
  add column if not exists due_amount numeric default 0,       -- ₹ baaki payment
  add column if not exists due_date text default '',           -- kab tak (e.g. 2026-12-31)
  add column if not exists due_note text default '';           -- kis cheez ka payment

-- Ticket par client aur Mbjare team ki baatcheet
create table if not exists mbjare_ticket_comments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references mbjare_tickets(id) on delete cascade,
  author text not null check (author in ('client', 'admin')),
  author_name text default '',
  body text not null,
  created_at timestamptz default now()
);

create index if not exists mbjare_ticket_comments_ticket_idx
  on mbjare_ticket_comments(ticket_id, created_at);

-- Sirf server (service-role key) padh / likh sakta hai
alter table mbjare_ticket_comments enable row level security;
