-- Due payment reminders (already applied). Supabase → SQL Editor to re-run.
alter table mbjare_clients alter column due_date drop default;
alter table mbjare_clients
  alter column due_date type date using nullif(trim(due_date::text), '')::date;
alter table mbjare_clients
  add column if not exists due_reminders boolean default true,   -- false = no reminders
  add column if not exists due_last_reminder date;               -- at most one per day

-- Daily at 10:00 IST (04:30 UTC). No key: the action is idempotent per day.
select cron.unschedule('mbjare_due_reminders') where exists (select 1 from cron.job where jobname = 'mbjare_due_reminders');
select cron.schedule(
  'mbjare_due_reminders',
  '30 4 * * *',
  $$select net.http_post(
      url := 'https://hybxysivdyznsoempdnr.supabase.co/functions/v1/mbjare-notify',
      body := '{"action":"due-reminders"}'::jsonb,
      headers := '{"Content-Type":"application/json"}'::jsonb
  )$$
);
