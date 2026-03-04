"use client";

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/browser';

type Profile = {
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
  friends_count: number;
};

type FriendRow = {
  id: string;
  name: string;
  avatar_url: string | null;
};

export default function ProfilePage() {
  const supabase = useMemo(() => createClient(), []);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [friends, setFriends] = useState<FriendRow[]>([]);
  const [showFriends, setShowFriends] = useState(false);

  async function loadFriends(userId: string) {
    const { data: followingRows } = await supabase
      .from('follows')
      .select('following_id')
      .eq('follower_id', userId);
    const followingIds = ((followingRows as any[]) || []).map((x) => x.following_id);
    if (!followingIds.length) {
      setFriends([]);
      return [];
    }

    const { data: followerRows } = await supabase
      .from('follows')
      .select('follower_id')
      .eq('following_id', userId)
      .in('follower_id', followingIds);
    const followerSet = new Set(((followerRows as any[]) || []).map((x) => x.follower_id));
    const mutualIds = followingIds.filter((id: string) => followerSet.has(id));

    if (!mutualIds.length) {
      setFriends([]);
      return [];
    }

    const { data } = await supabase
      .from('profiles')
      .select('id, name, avatar_url')
      .in('id', mutualIds);
    const list = (data as FriendRow[]) || [];
    setFriends(list);
    return list;
  }

  async function load() {
    const { data: userRes } = await supabase.auth.getUser();
    const userId = userRes.user?.id;
    if (!userId) return;

    const full = await supabase
      .from('profiles')
      .select('public_id, name, age, gender, bio, avatar_url, looking_for, city, interests')
      .eq('id', userId)
      .single();
    let data = full.data as any;

    if (full.error && /public_id/.test(full.error.message)) {
      const basic = await supabase
        .from('profiles')
        .select('name, age, gender, bio, avatar_url, looking_for, city, interests')
        .eq('id', userId)
        .single();
      if (basic.error) {
        setNotice(basic.error.message);
        return;
      }
      data = { ...(basic.data as any), public_id: null };
    }

    const [{ count: followers }, { count: following }] = await Promise.all([
      supabase.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', userId),
      supabase.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', userId),
    ]);
    const mutualFriends = await loadFriends(userId);

    setProfile({
      ...(data as Profile),
      followers_count: followers || 0,
      following_count: following || 0,
      friends_count: mutualFriends.length,
    });
  }

  useEffect(() => {
    load();
  }, []);

  async function uploadAvatar(file: File | null) {
    if (!file) return;
    const { data: userRes } = await supabase.auth.getUser();
    const userId = userRes.user?.id;
    if (!userId) return;

    const ext = file.name.split('.').pop() || 'jpg';
    const path = `${userId}/${Date.now()}.${ext}`;

    const { error: uploadError } = await supabase.storage.from('avatars').upload(path, file, { upsert: true });
    if (uploadError) {
      setNotice(uploadError.message);
      return;
    }

    const { data } = supabase.storage.from('avatars').getPublicUrl(path);
    const { error } = await supabase.from('profiles').update({ avatar_url: data.publicUrl }).eq('id', userId);
    setNotice(error ? error.message : 'Avatar updated');
    await load();
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);

    const form = new FormData(e.currentTarget);
    const values = {
      name: String(form.get('name')),
      age: Number(form.get('age')),
      gender: String(form.get('gender')),
      bio: String(form.get('bio') || ''),
      city: String(form.get('city') || ''),
      looking_for: String(form.get('looking_for') || 'Friends'),
      interests: String(form.get('interests') || '')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    };

    const { data: userRes } = await supabase.auth.getUser();
    const userId = userRes.user?.id;
    if (!userId) return;

    const { error } = await supabase.from('profiles').update(values).eq('id', userId);
    setNotice(error ? error.message : 'Profile saved');
    setSaving(false);
    await load();
  }

  async function messageFriend(friendId: string) {
    const { data, error } = await supabase.rpc('ensure_conversation', { target_user_id: friendId });
    if (error) {
      setNotice(error.message);
      return;
    }
    window.location.href = `/chat/${data}`;
  }

  return (
    <main className="mx-auto max-w-3xl p-6 md:p-10">
      <section className="card glow-card p-6">
        <h1 className="text-2xl font-black">Your profile</h1>
        {notice && <p className="mt-2 text-sm text-ink/70">{notice}</p>}

        <div className="mt-4 flex items-center gap-4">
          <img
            src={profile?.avatar_url || 'https://placehold.co/88x88'}
            alt="avatar"
            className="h-20 w-20 rounded-full object-cover"
            loading="lazy"
            decoding="async"
          />
          <label className="btn-secondary cursor-pointer">
            Upload photo
            <input
              type="file"
              className="hidden"
              accept="image/*"
              onChange={(e) => uploadAvatar(e.target.files?.[0] || null)}
            />
          </label>
        </div>
        {profile?.public_id && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-ink/10 bg-white p-3">
            <p className="text-sm text-ink/70">
              Your share ID: <span className="font-bold text-ink">{profile.public_id}</span>
            </p>
            <button
              className="btn-secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(profile.public_id || '');
                setNotice('User ID copied.');
              }}
            >
              Copy ID
            </button>
          </div>
        )}

        <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
          <div className="rounded-xl border border-ink/10 bg-white p-3">
            <p className="text-ink/60">Followers</p>
            <p className="text-xl font-bold">{profile?.followers_count || 0}</p>
          </div>
          <div className="rounded-xl border border-ink/10 bg-white p-3">
            <p className="text-ink/60">Following</p>
            <p className="text-xl font-bold">{profile?.following_count || 0}</p>
          </div>
          <button
            className="rounded-xl border border-ink/10 bg-white p-3 text-left transition hover:border-ink/30"
            onClick={() => setShowFriends((x) => !x)}
          >
            <p className="text-ink/60">Friends</p>
            <p className="text-xl font-bold">{profile?.friends_count || 0}</p>
          </button>
        </div>
        <p className="mt-2 text-xs text-ink/55">
          Only counts are visible. Detailed follower/following lists are private.
        </p>
        {showFriends && (
          <div className="mt-3 rounded-xl border border-ink/10 bg-white p-3">
            <p className="text-sm font-bold">Your friends</p>
            <div className="mt-2 space-y-2">
              {friends.map((f) => (
                <div key={f.id} className="flex items-center justify-between rounded-lg border border-ink/10 p-2">
                  <div className="flex items-center gap-2">
                    <img
                      src={f.avatar_url || 'https://placehold.co/36x36'}
                      alt={f.name}
                      className="h-9 w-9 rounded-full object-cover"
                    />
                    <p className="font-semibold">{f.name}</p>
                  </div>
                  <button className="btn-secondary" onClick={() => messageFriend(f.id)}>
                    Message
                  </button>
                </div>
              ))}
              {!friends.length && <p className="text-sm text-ink/60">No friends yet.</p>}
            </div>
          </div>
        )}

        <form className="mt-5 space-y-3" onSubmit={save}>
          <input className="input" name="name" defaultValue={profile?.name || ''} placeholder="Name" required />
          <input
            className="input"
            name="age"
            type="number"
            defaultValue={profile?.age || 18}
            min={18}
            max={99}
            required
          />
          <select className="input" name="gender" defaultValue={profile?.gender || 'Prefer not to say'}>
            <option>Male</option>
            <option>Female</option>
            <option>Non-binary</option>
            <option>Prefer not to say</option>
          </select>
          <input className="input" name="city" placeholder="City" defaultValue={profile?.city || ''} />
          <select className="input" name="looking_for" defaultValue={profile?.looking_for || 'Friends'}>
            <option>Friends</option>
            <option>Dating</option>
            <option>Serious relationship</option>
            <option>Networking</option>
          </select>
          <input
            className="input"
            name="interests"
            placeholder="Interests (comma separated)"
            defaultValue={(profile?.interests || []).join(', ')}
          />
          <textarea className="input" name="bio" rows={3} defaultValue={profile?.bio || ''} />
          <button className="btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save profile'}
          </button>
        </form>
      </section>
    </main>
  );
}
