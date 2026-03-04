-- Shareable unique user ID for search/discovery.
-- Run once in Supabase SQL editor.

alter table public.profiles
  add column if not exists public_id text;

create unique index if not exists profiles_public_id_key
  on public.profiles(public_id);

do $$
declare
  r record;
  candidate text;
begin
  for r in
    select id, name
    from public.profiles
    where public_id is null or trim(public_id) = ''
  loop
    candidate :=
      lower(
        regexp_replace(
          coalesce(nullif(r.name, ''), 'user'),
          '[^a-zA-Z0-9]+',
          '',
          'g'
        )
      );
    if candidate = '' then
      candidate := 'user';
    end if;
    candidate := substr(candidate, 1, 12) || '_' || substr(replace(r.id::text, '-', ''), 1, 6);

    update public.profiles
    set public_id = candidate
    where id = r.id;
  end loop;
end $$;

