-- Update profile summary RPC to include shareable public_id.
-- Run once in Supabase SQL editor.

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

grant execute on function public.get_profile_summary(uuid) to authenticated;

