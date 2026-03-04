-- Safe incremental upgrade for chat ticks + edit/delete features.
-- Run this in Supabase SQL Editor once.

alter table public.messages
  add column if not exists delivery_status text not null default 'sent';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'messages_delivery_status_check'
  ) then
    alter table public.messages
      add constraint messages_delivery_status_check
      check (delivery_status in ('sent', 'delivered', 'seen'));
  end if;
end $$;

alter table public.messages
  add column if not exists edited_at timestamptz;

alter table public.messages
  add column if not exists deleted_for_everyone boolean not null default false;

create table if not exists public.message_hidden (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, message_id)
);

alter table public.message_hidden enable row level security;

drop policy if exists "message_hidden_read_own" on public.message_hidden;
create policy "message_hidden_read_own"
on public.message_hidden for select
using (auth.uid() = user_id);

drop policy if exists "message_hidden_insert_own" on public.message_hidden;
create policy "message_hidden_insert_own"
on public.message_hidden for insert
with check (auth.uid() = user_id);

drop policy if exists "message_hidden_delete_own" on public.message_hidden;
create policy "message_hidden_delete_own"
on public.message_hidden for delete
using (auth.uid() = user_id);

