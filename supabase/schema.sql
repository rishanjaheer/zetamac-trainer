-- Zetamac Trainer: one row of saved progress per account.
-- Run this once in your Supabase project: Dashboard → SQL Editor → New query → paste → Run.

create table if not exists public.progress (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  stats      jsonb not null default '{}'::jsonb,  -- timing per question type
  runs       jsonb not null default '[]'::jsonb,  -- final runs and training sessions
  settings   jsonb not null default '{}'::jsonb,  -- Chaser on/off and target
  updated_at timestamptz not null default now()
);

-- Signed-in users may use the table at all (newer Supabase projects don't grant this by default).
-- Signed-out visitors get nothing. The policies below then limit each user to their own row.
grant select, insert, update on public.progress to authenticated;

-- Row level security: each signed-in user can only read and write their own row.
alter table public.progress enable row level security;

drop policy if exists "Read own progress" on public.progress;
create policy "Read own progress" on public.progress
  for select using (auth.uid() = user_id);

drop policy if exists "Insert own progress" on public.progress;
create policy "Insert own progress" on public.progress
  for insert with check (auth.uid() = user_id);

drop policy if exists "Update own progress" on public.progress;
create policy "Update own progress" on public.progress
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
