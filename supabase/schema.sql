create extension if not exists "uuid-ossp";

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  public_id text unique,
  name text not null default '',
  age int not null default 18 check (age >= 18 and age <= 99),
  gender text not null default 'Prefer not to say',
  bio text,
  avatar_url text,
  looking_for text not null default 'Friends',
  city text,
  interests text[] not null default '{}',
  policy_accepted boolean not null default false,
  last_seen timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists public_id text;
create unique index if not exists profiles_public_id_key on public.profiles(public_id);

alter table public.profiles add column if not exists looking_for text not null default 'Friends';
alter table public.profiles add column if not exists city text;
alter table public.profiles add column if not exists interests text[] not null default '{}';

create table if not exists public.follows (
  follower_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  following_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create table if not exists public.friend_requests (
  id uuid primary key default uuid_generate_v4(),
  sender_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  receiver_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  unique (sender_id, receiver_id)
);

create table if not exists public.conversations (
  id uuid primary key default uuid_generate_v4(),
  user_a uuid not null references auth.users(id) on delete cascade,
  user_b uuid not null references auth.users(id) on delete cascade,
  vanish_mode_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  check (user_a <> user_b)
);

alter table public.conversations
  add column if not exists vanish_mode_enabled boolean not null default false;

create unique index if not exists conversations_pair_unique on public.conversations (
  least(user_a, user_b),
  greatest(user_a, user_b)
);

create table if not exists public.messages (
  id uuid primary key default uuid_generate_v4(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  body text,
  image_url text,
  vanish boolean not null default false,
  delivery_status text not null default 'sent' check (delivery_status in ('sent', 'delivered', 'seen')),
  edited_at timestamptz,
  deleted_for_everyone boolean not null default false,
  created_at timestamptz not null default now(),
  check (body is not null or image_url is not null)
);

alter table public.messages add column if not exists vanish boolean not null default false;
alter table public.messages add column if not exists delivery_status text not null default 'sent';
alter table public.messages add column if not exists edited_at timestamptz;
alter table public.messages add column if not exists deleted_for_everyone boolean not null default false;

create table if not exists public.message_hidden (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, message_id)
);

create table if not exists public.notifications (
  id uuid primary key default uuid_generate_v4(),
  to_user_id uuid not null references auth.users(id) on delete cascade,
  from_user_id uuid references auth.users(id) on delete set null default auth.uid(),
  type text not null default 'general',
  content text not null default '',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.blocked_users (
  blocker_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
as $$
begin
  insert into public.profiles(
    id,
    name,
    age,
    gender,
    bio,
    looking_for,
    city,
    interests,
    policy_accepted
  )
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', ''),
    greatest(18, least(99, coalesce((new.raw_user_meta_data->>'age')::int, 18))),
    coalesce(new.raw_user_meta_data->>'gender', 'Prefer not to say'),
    nullif(new.raw_user_meta_data->>'bio', ''),
    coalesce(new.raw_user_meta_data->>'looking_for', 'Friends'),
    nullif(new.raw_user_meta_data->>'city', ''),
    case
      when coalesce(new.raw_user_meta_data->>'interests', '') = '' then '{}'
      else regexp_split_to_array(new.raw_user_meta_data->>'interests', '\s*,\s*')
    end,
    coalesce((new.raw_user_meta_data->>'policy_accepted')::boolean, false)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.ensure_conversation(target_user_id uuid)
returns uuid
language plpgsql
security definer
as $$
declare
  conv_id uuid;
  requester uuid := auth.uid();
begin
  if requester is null then
    raise exception 'Not authenticated';
  end if;

  if exists (
    select 1 from public.blocked_users b
    where (b.blocker_id = requester and b.blocked_id = target_user_id)
       or (b.blocker_id = target_user_id and b.blocked_id = requester)
  ) then
    raise exception 'Chat unavailable because one user blocked the other';
  end if;

  if not exists (
    select 1 from public.follows f
    where f.follower_id = requester and f.following_id = target_user_id
  ) or not exists (
    select 1 from public.follows f
    where f.follower_id = target_user_id and f.following_id = requester
  ) then
    raise exception 'Both users must follow each other before DM';
  end if;

  select id into conv_id
  from public.conversations
  where (user_a = requester and user_b = target_user_id)
     or (user_a = target_user_id and user_b = requester)
  limit 1;

  if conv_id is null then
    insert into public.conversations(user_a, user_b)
    values (requester, target_user_id)
    returning id into conv_id;
  end if;

  return conv_id;
end;
$$;

drop function if exists public.get_profile_summary(uuid);
create or replace function public.get_profile_summary(target_user_id uuid)
returns table (
  id uuid,
  public_id text,
  name text,
  age int,
  gender text,
  bio text,
  avatar_url text,
  looking_for text,
  city text,
  interests text[],
  followers_count bigint,
  following_count bigint
)
language sql
security definer
as $$
  select
    p.id,
    p.public_id,
    p.name,
    p.age,
    p.gender,
    p.bio,
    p.avatar_url,
    p.looking_for,
    p.city,
    p.interests,
    (select count(*) from public.follows f where f.following_id = p.id) as followers_count,
    (select count(*) from public.follows f where f.follower_id = p.id) as following_count
  from public.profiles p
  where p.id = target_user_id;
$$;

alter table public.profiles enable row level security;
alter table public.follows enable row level security;
alter table public.friend_requests enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.blocked_users enable row level security;
alter table public.message_hidden enable row level security;

drop policy if exists "profiles_read_all" on public.profiles;
create policy "profiles_read_all"
on public.profiles for select
using (true);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
on public.profiles for update
using (auth.uid() = id)
with check (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
on public.profiles for insert
with check (auth.uid() = id);

drop policy if exists "follows_read_all" on public.follows;
create policy "follows_read_all"
on public.follows for select
using (true);

drop policy if exists "follows_insert_own" on public.follows;
create policy "follows_insert_own"
on public.follows for insert
with check (auth.uid() = follower_id);

drop policy if exists "follows_delete_own" on public.follows;
create policy "follows_delete_own"
on public.follows for delete
using (auth.uid() = follower_id);

drop policy if exists "friend_requests_read_participants" on public.friend_requests;
create policy "friend_requests_read_participants"
on public.friend_requests for select
using (auth.uid() = sender_id or auth.uid() = receiver_id);

drop policy if exists "friend_requests_insert_sender" on public.friend_requests;
create policy "friend_requests_insert_sender"
on public.friend_requests for insert
with check (auth.uid() = sender_id);

drop policy if exists "friend_requests_update_receiver" on public.friend_requests;
create policy "friend_requests_update_receiver"
on public.friend_requests for update
using (auth.uid() = receiver_id)
with check (auth.uid() = receiver_id);

drop policy if exists "conversations_read_participants" on public.conversations;
create policy "conversations_read_participants"
on public.conversations for select
using (auth.uid() = user_a or auth.uid() = user_b);

drop policy if exists "conversations_insert_participants" on public.conversations;
create policy "conversations_insert_participants"
on public.conversations for insert
with check (auth.uid() = user_a or auth.uid() = user_b);

drop policy if exists "conversations_delete_participants" on public.conversations;
create policy "conversations_delete_participants"
on public.conversations for delete
using (auth.uid() = user_a or auth.uid() = user_b);

drop policy if exists "messages_read_participants" on public.messages;
create policy "messages_read_participants"
on public.messages for select
using (
  exists (
    select 1 from public.conversations c
    where c.id = conversation_id
      and (c.user_a = auth.uid() or c.user_b = auth.uid())
  )
);

drop policy if exists "messages_insert_participants" on public.messages;
create policy "messages_insert_participants"
on public.messages for insert
with check (
  auth.uid() = sender_id
  and exists (
    select 1 from public.conversations c
    where c.id = conversation_id
      and (c.user_a = auth.uid() or c.user_b = auth.uid())
  )
);

drop policy if exists "messages_delete_participants" on public.messages;
create policy "messages_delete_participants"
on public.messages for delete
using (
  exists (
    select 1 from public.conversations c
    where c.id = conversation_id
      and (c.user_a = auth.uid() or c.user_b = auth.uid())
  )
);

drop policy if exists "messages_update_participants" on public.messages;
create policy "messages_update_participants"
on public.messages for update
using (
  exists (
    select 1 from public.conversations c
    where c.id = conversation_id
      and (c.user_a = auth.uid() or c.user_b = auth.uid())
  )
)
with check (
  exists (
    select 1 from public.conversations c
    where c.id = conversation_id
      and (c.user_a = auth.uid() or c.user_b = auth.uid())
  )
);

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

drop policy if exists "notifications_read_own" on public.notifications;
create policy "notifications_read_own"
on public.notifications for select
using (auth.uid() = to_user_id);

drop policy if exists "notifications_insert_sender" on public.notifications;
create policy "notifications_insert_sender"
on public.notifications for insert
with check (auth.uid() = from_user_id);

drop policy if exists "notifications_update_owner" on public.notifications;
create policy "notifications_update_owner"
on public.notifications for update
using (auth.uid() = to_user_id)
with check (auth.uid() = to_user_id);

drop policy if exists "notifications_delete_owner" on public.notifications;
create policy "notifications_delete_owner"
on public.notifications for delete
using (auth.uid() = to_user_id);

drop policy if exists "blocked_users_read_own" on public.blocked_users;
create policy "blocked_users_read_own"
on public.blocked_users for select
using (auth.uid() = blocker_id);

drop policy if exists "blocked_users_insert_own" on public.blocked_users;
create policy "blocked_users_insert_own"
on public.blocked_users for insert
with check (auth.uid() = blocker_id);

drop policy if exists "blocked_users_delete_own" on public.blocked_users;
create policy "blocked_users_delete_own"
on public.blocked_users for delete
using (auth.uid() = blocker_id);

grant usage on schema public to anon, authenticated;
grant all on all tables in schema public to authenticated;
grant execute on function public.ensure_conversation(uuid) to authenticated;
grant execute on function public.get_profile_summary(uuid) to authenticated;

insert into storage.buckets (id, name, public)
select 'avatars', 'avatars', true
where not exists (select 1 from storage.buckets where id = 'avatars');

insert into storage.buckets (id, name, public)
select 'chat-images', 'chat-images', true
where not exists (select 1 from storage.buckets where id = 'chat-images');

drop policy if exists "Public can view avatars/chat-images" on storage.objects;
create policy "Public can view avatars/chat-images"
on storage.objects for select
using (bucket_id in ('avatars', 'chat-images'));

drop policy if exists "Authenticated can upload avatars/chat-images" on storage.objects;
create policy "Authenticated can upload avatars/chat-images"
on storage.objects for insert
to authenticated
with check (bucket_id in ('avatars', 'chat-images'));

drop policy if exists "Owners can update avatars/chat-images" on storage.objects;
create policy "Owners can update avatars/chat-images"
on storage.objects for update
to authenticated
using (owner = auth.uid())
with check (owner = auth.uid());

drop policy if exists "Owners can delete avatars/chat-images" on storage.objects;
create policy "Owners can delete avatars/chat-images"
on storage.objects for delete
to authenticated
using (owner = auth.uid());
