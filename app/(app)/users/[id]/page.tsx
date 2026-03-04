"use client";

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/browser';

type ViewProfile = {
  id: string;
  public_id: string | null;
  name: string;
  age: number;
  gender: string;
  bio: string | null;
  avatar_url: string | null;
  looking_for: string | null;
  city: string | null;
  interests: string[] | null;
  followers_count: number;
  following_count: number;
};

export default function UserProfilePage({ params }: { params: { id: string } }) {
  const supabase = useMemo(() => createClient(), []);
  const [profile, setProfile] = useState<ViewProfile | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    async function load() {
    const { data, error } = await supabase.rpc('get_profile_summary', { target_user_id: params.id });
      if (error) {
        if (error.message.includes('public_id')) {
          const fallback = await supabase
            .from('profiles')
            .select('id, name, age, gender, bio, avatar_url, looking_for, city, interests')
            .eq('id', params.id)
            .maybeSingle();
          if (fallback.error) {
            setNotice(fallback.error.message);
            return;
          }
          if (!fallback.data) {
            setNotice('Profile not found.');
            return;
          }
          const p = fallback.data as any;
          setProfile({
            id: p.id,
            public_id: null,
            name: p.name,
            age: p.age,
            gender: p.gender,
            bio: p.bio,
            avatar_url: p.avatar_url,
            looking_for: p.looking_for,
            city: p.city,
            interests: p.interests || [],
            followers_count: 0,
            following_count: 0,
          });
          return;
        }
        setNotice(error.message);
        return;
      }
      setProfile(data?.[0] || null);
    }

    load();
  }, [params.id]);

  async function follow() {
    if (!confirm('Follow this user?')) return;
    const { error } = await supabase.from('follows').insert({ following_id: params.id });
    setNotice(error ? error.message : 'Followed');
  }

  async function unfollow() {
    if (!confirm('Unfollow this user?')) return;
    const { error } = await supabase.from('follows').delete().eq('following_id', params.id);
    setNotice(error ? error.message : 'Unfollowed');
  }

  async function block() {
    if (!confirm('Block this user?')) return;
    const { error } = await supabase.from('blocked_users').insert({ blocked_id: params.id });
    setNotice(error ? error.message : 'Blocked user');
  }

  async function message() {
    const { data, error } = await supabase.rpc('ensure_conversation', { target_user_id: params.id });
    if (error) {
      setNotice(error.message.includes('follow') ? 'Both users must follow each other to message.' : error.message);
      return;
    }
    window.location.href = `/chat/${data}`;
  }

  if (!profile) {
    return <main className="p-6">Loading profile...</main>;
  }

  return (
    <main className="mx-auto max-w-3xl p-6 md:p-10">
      <section className="card glow-card p-6">
        {notice && <p className="mb-3 text-sm text-ink/70">{notice}</p>}
        <div className="flex items-center gap-4">
          <img
            src={profile.avatar_url || 'https://placehold.co/96x96'}
            alt={profile.name}
            className="h-24 w-24 rounded-full object-cover"
            loading="lazy"
            decoding="async"
          />
          <div>
            <h1 className="text-3xl font-black">{profile.name}</h1>
            {profile.public_id && <p className="text-xs text-ink/60">ID: {profile.public_id}</p>}
            <p className="text-ink/70">
              {profile.age} - {profile.gender}
            </p>
            <p className="text-sm text-ink/60">
              {profile.city || 'City hidden'} - {profile.looking_for || 'Friends'}
            </p>
          </div>
        </div>

        <p className="mt-4 text-ink/80">{profile.bio || 'No bio yet.'}</p>
        {!!profile.interests?.length && (
          <div className="mt-3 flex flex-wrap gap-2">
            {profile.interests.map((i) => (
              <span key={i} className="pill">
                #{i}
              </span>
            ))}
          </div>
        )}

        <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl border border-ink/10 p-3">
            <p className="text-ink/60">Followers</p>
            <p className="text-xl font-bold">{profile.followers_count}</p>
          </div>
          <div className="rounded-xl border border-ink/10 p-3">
            <p className="text-ink/60">Following</p>
            <p className="text-xl font-bold">{profile.following_count}</p>
          </div>
        </div>

        <p className="mt-3 text-xs text-ink/55">
          For privacy, detailed follower/following lists are hidden.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button className="btn-primary" onClick={follow}>
            Follow
          </button>
          <button className="btn-secondary" onClick={message}>
            Message
          </button>
          <button className="btn-secondary" onClick={unfollow}>
            Unfollow
          </button>
          <button className="btn-secondary" onClick={block}>
            Block
          </button>
        </div>
      </section>
    </main>
  );
}
