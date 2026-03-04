-- Shared vanish mode per conversation.
-- Run once in Supabase SQL editor.

alter table public.conversations
  add column if not exists vanish_mode_enabled boolean not null default false;

