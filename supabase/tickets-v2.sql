-- Ek baar run karo: client tickets me type, project, links aur attachments.
-- Supabase → SQL Editor → paste → Run. (Purane tickets par koi asar nahi.)

alter table mbjare_tickets
  add column if not exists request_type text default 'General sawal',  -- Bug / Feature / Content…
  add column if not exists project text default '',                    -- kaunsi website / app
  add column if not exists links jsonb not null default '[]',
  add column if not exists attachments jsonb not null default '[]';     -- [{path,name,size,type}]

-- Attachments ke liye PRIVATE bucket (public link nahi; site short-lived signed links deti hai).
-- 10 MB per file.
insert into storage.buckets (id, name, public, file_size_limit)
values ('ticket-files', 'ticket-files', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = 10485760;
