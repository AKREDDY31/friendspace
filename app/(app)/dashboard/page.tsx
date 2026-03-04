"use client";

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/browser';
import type { Profile } from '@/types';

type DiscoveryProfile = Profile & {
  public_id: string | null;
  looking_for: string | null;
  city: string | null;
  interests: string[] | null;
};

export default function DashboardPage() {
  const supabase = useMemo(() => createClient(), []);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [results, setResults] = useState<DiscoveryProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('Discover people based on your preferences.');
  const [minAge, setMinAge] = useState(18);
  const [maxAge, setMaxAge] = useState(99);
  const [genderFilter, setGenderFilter] = useState('All');
  const [intentFilter, setIntentFilter] = useState('All');
  const [searchText, setSearchText] = useState('');
  const [presenceMode, setPresenceMode] = useState<'all' | 'active'>('all');
  const [cardNotice, setCardNotice] = useState<Record<string, string>>({});
  const [followingSet, setFollowingSet] = useState<Set<string>>(new Set());
  const [followerSet, setFollowerSet] = useState<Set<string>>(new Set());
  const [blockedSet, setBlockedSet] = useState<Set<string>>(new Set());
  const [blockedBySet, setBlockedBySet] = useState<Set<string>>(new Set());
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);

  const activeThreshold = useMemo(() => new Date(Date.now() - 5 * 60 * 1000), []);

  function showCardNotice(userId: string, text: string) {
    setCardNotice((prev) => ({ ...prev, [userId]: text }));
    setTimeout(() => {
      setCardNotice((prev) => {
        const next = { ...prev };
        delete next[userId];
        return next;
      });
    }, 2500);
  }

  function isOnline(lastSeen: string) {
    return new Date(lastSeen).getTime() > activeThreshold.getTime();
  }

  async function loadRelationships(me: string) {
    const [{ data: following }, { data: followers }, { data: blocks }, { data: blockedBy }] =
      await Promise.all([
        supabase.from('follows').select('following_id').eq('follower_id', me),
        supabase.from('follows').select('follower_id').eq('following_id', me),
        supabase.from('blocked_users').select('blocked_id').eq('blocker_id', me),
        supabase.from('blocked_users').select('blocker_id').eq('blocked_id', me),
      ]);

    setFollowingSet(new Set(((following as any[]) || []).map((x) => x.following_id)));
    setFollowerSet(new Set(((followers as any[]) || []).map((x) => x.follower_id)));
    setBlockedSet(new Set(((blocks as any[]) || []).map((x) => x.blocked_id)));
    setBlockedBySet(new Set(((blockedBy as any[]) || []).map((x) => x.blocker_id)));
  }

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      const me = data.user?.id ?? null;
      setCurrentUserId(me);
      if (!me) return;

      await loadRelationships(me);
      await searchProfiles(me);
    });

    const timer = setInterval(async () => {
      const { data } = await supabase.auth.getUser();
      if (data.user) {
        await supabase
          .from('profiles')
          .update({ last_seen: new Date().toISOString() })
          .eq('id', data.user.id);
      }
    }, 30000);

    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!currentUserId) return;

    const refresh = () => {
      searchProfiles(currentUserId);
    };

    const interval = setInterval(refresh, 20000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [currentUserId]);

  useEffect(() => {
    if (!currentUserId) return;

    const channel = supabase
      .channel('dashboard-profiles-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => {
        searchProfiles(currentUserId);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUserId, supabase]);

  async function searchProfiles(meArg?: string) {
    const me = meArg || currentUserId;
    if (!me) return;
    await loadRelationships(me);

    setLoading(true);
    setMessage('Fetching profiles...');

    const extendedQuery = await supabase
      .from('profiles')
      .select('id, public_id, name, age, gender, bio, avatar_url, last_seen, looking_for, city, interests')
      .order('created_at', { ascending: false })
      .limit(200);

    let rows: any[] | null = extendedQuery.data;
    let queryError = extendedQuery.error;

    if (queryError && /looking_for|city|interests|public_id/.test(queryError.message)) {
      const basicQuery = await supabase
        .from('profiles')
        .select('id, public_id, name, age, gender, bio, avatar_url, last_seen')
        .order('created_at', { ascending: false })
        .limit(200);
      rows = basicQuery.data as any[] | null;
      queryError = basicQuery.error;
    }

    if (queryError) {
      setMessage(queryError.message);
      setLoading(false);
      return;
    }

    const normalized = (rows || []).map((r) => ({
      ...r,
      public_id: r.public_id ?? null,
      looking_for: r.looking_for ?? 'Friends',
      city: r.city ?? null,
      interests: r.interests ?? [],
      last_seen: r.last_seen ?? new Date(0).toISOString(),
    })) as DiscoveryProfile[];

    setResults(normalized.filter((x) => x.id !== me));
    setMessage('Profiles loaded.');
    setLoading(false);
  }

  async function followUser(userId: string) {
    if (!confirm('Follow this user?')) return;
    const { data: meRes } = await supabase.auth.getUser();
    const me = meRes.user?.id;
    if (!me) {
      showCardNotice(userId, 'Please login again.');
      return;
    }

    const { error } = await supabase.from('follows').insert({ following_id: userId });
    if (error) {
      showCardNotice(userId, error.message);
      return;
    }

    // Keep request ledger in sync so receiver can accept from Requests/Notifications.
    await supabase.from('friend_requests').upsert(
      {
        sender_id: me,
        receiver_id: userId,
        status: 'pending',
      },
      { onConflict: 'sender_id,receiver_id' }
    );

    await supabase.from('notifications').insert({
      to_user_id: userId,
      type: 'follow',
      content: 'started following you',
    });
    showCardNotice(userId, 'Followed this user.');
    if (currentUserId) await loadRelationships(currentUserId);
  }

  async function unfollowUser(userId: string) {
    if (!confirm('Unfollow this user?')) return;
    const { error } = await supabase
      .from('follows')
      .delete()
      .eq('following_id', userId);
    showCardNotice(userId, error ? error.message : 'Unfollowed user.');
    if (currentUserId) await loadRelationships(currentUserId);
  }

  async function blockUser(userId: string) {
    if (!confirm('Block this user?')) return;
    const { error } = await supabase.from('blocked_users').insert({ blocked_id: userId });
    showCardNotice(userId, error ? error.message : 'User blocked.');
    if (currentUserId) await loadRelationships(currentUserId);
  }

  async function startOrOpenChat(otherUserId: string) {
    const { data, error } = await supabase.rpc('ensure_conversation', {
      target_user_id: otherUserId,
    });

    if (error) {
      showCardNotice(
        otherUserId,
        error.message.includes('follow')
          ? 'User needs to follow you first, then DM.'
          : error.message
      );
      return;
    }
    window.location.href = `/chat/${data}`;
  }

  const visibleResults = results.filter((u) => {
    const q = searchText.trim().toLowerCase();
    const genderOk = genderFilter === 'All' || u.gender === genderFilter;
    const intentOk = intentFilter === 'All' || (u.looking_for || 'Friends') === intentFilter;
    const presenceOk = presenceMode === 'all' || isOnline(u.last_seen);
    const searchOk =
      q === '' ||
      u.name.toLowerCase().includes(q) ||
      (u.public_id || '').toLowerCase().includes(q);
    const blocked = blockedSet.has(u.id) || blockedBySet.has(u.id);
    const mutual = followingSet.has(u.id) && followerSet.has(u.id);

    return (
      u.age >= minAge &&
      u.age <= maxAge &&
      genderOk &&
      intentOk &&
      presenceOk &&
      searchOk &&
      !blocked &&
      !mutual
    );
  });

  return (
    <main className="mx-auto max-w-6xl p-4 md:p-8">
      <section className="card glow-card p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black">Discover</h1>
            <p className="text-sm text-black/65">
              Follow to send interest. If they follow back, you can chat.
            </p>
          </div>
          <button className="btn-primary" onClick={() => searchProfiles()} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh feed'}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            className={presenceMode === 'all' ? 'btn-primary' : 'chip-btn'}
            onClick={() => setPresenceMode('all')}
          >
            All users
          </button>
          <button
            className={presenceMode === 'active' ? 'btn-primary' : 'chip-btn'}
            onClick={() => setPresenceMode('active')}
          >
            Online now
          </button>
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-2xl border border-black/10 bg-white/90 p-2">
          <input
            className="input border-0 focus:border-0"
            placeholder="Search by name or user ID (e.g. anil_1234)"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
          <button className="btn-primary h-10 w-10 p-0" onClick={() => searchProfiles()} aria-label="Search users">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M20 20L16.5 16.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="mt-4 grid gap-3 rounded-2xl border border-black/10 bg-white/80 p-4 md:grid-cols-4">
          <div>
            <label className="text-xs font-semibold text-black/60">Min age</label>
            <input
              className="input mt-1"
              type="number"
              min={18}
              max={99}
              value={minAge}
              onChange={(e) => setMinAge(Number(e.target.value))}
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-black/60">Max age</label>
            <input
              className="input mt-1"
              type="number"
              min={18}
              max={99}
              value={maxAge}
              onChange={(e) => setMaxAge(Number(e.target.value))}
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-black/60">Gender</label>
            <select className="input mt-1" value={genderFilter} onChange={(e) => setGenderFilter(e.target.value)}>
              <option>All</option>
              <option>Male</option>
              <option>Female</option>
              <option>Non-binary</option>
              <option>Prefer not to say</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-black/60">Looking for</label>
            <select className="input mt-1" value={intentFilter} onChange={(e) => setIntentFilter(e.target.value)}>
              <option>All</option>
              <option>Friends</option>
              <option>Dating</option>
              <option>Serious relationship</option>
              <option>Networking</option>
            </select>
          </div>
        </div>

        <p className="mt-3 text-sm text-ink/70">{message}</p>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibleResults.map((u) => {
            const tags = (u.interests || []).slice(0, 4);
            const isFollowing = followingSet.has(u.id);
            const followsBack = followerSet.has(u.id);
            const expanded = expandedUserId === u.id;

            return (
              <article
                key={u.id}
                className="rounded-2xl border border-black/10 bg-white p-3 shadow-sm transition hover:shadow-md"
              >
                <button
                  className="flex w-full items-center gap-3 text-left"
                  onClick={() => setExpandedUserId(expanded ? null : u.id)}
                >
                  <img
                    src={u.avatar_url || 'https://placehold.co/72x72'}
                    alt={u.name}
                    className="h-14 w-14 rounded-full object-cover"
                    loading="lazy"
                    decoding="async"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-lg font-black">{u.name}</p>
                    {u.public_id && <p className="text-xs text-ink/60">ID: {u.public_id}</p>}
                    <p className="text-sm text-ink/70">
                      {u.age} - {u.gender}
                      {u.city ? ` - ${u.city}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="pill">{u.looking_for || 'Friends'}</span>
                    <span className={`pill ${isOnline(u.last_seen) ? '' : 'opacity-75'}`}>
                      {isOnline(u.last_seen) ? 'Online' : 'Offline'}
                    </span>
                  </div>
                </button>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  {!isFollowing ? (
                    <button className="btn-primary h-10" onClick={() => followUser(u.id)}>
                      Follow
                    </button>
                  ) : (
                    <button className="btn-secondary h-10" disabled>
                      {followsBack ? 'Connected' : 'Requested'}
                    </button>
                  )}
                  <button className="btn-secondary h-10" onClick={() => startOrOpenChat(u.id)}>
                    Message
                  </button>
                </div>

                {expanded && (
                  <div className="mt-3 space-y-3 rounded-xl border border-black/10 bg-black/[0.02] p-3">
                    <p className="text-sm text-ink/80">{u.bio || 'No bio yet.'}</p>

                    {!!tags.length && (
                      <div className="flex flex-wrap gap-2">
                        {tags.map((tag) => (
                          <span key={tag} className="pill">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                    {isFollowing && (
                      <button className="btn-secondary h-10" onClick={() => unfollowUser(u.id)}>
                        Unfollow
                      </button>
                    )}
                    <button className="btn-secondary h-10" onClick={() => blockUser(u.id)}>
                      Block
                    </button>
                    </div>
                  </div>
                )}

                <div className="mt-2">
                  {cardNotice[u.id] && (
                    <p className="rounded-lg bg-black px-3 py-2 text-xs text-white">
                      {cardNotice[u.id]}
                    </p>
                  )}
                  <Link href={`/users/${u.id}`} className="mt-2 inline-flex text-sm font-semibold text-black/70 underline">
                    View full profile
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
        {!visibleResults.length && (
          <div className="mt-5 rounded-2xl border border-black/10 bg-white p-4 text-sm text-black/60">
            No matching users right now. Try widening filters or switch to All users.
          </div>
        )}
      </section>
    </main>
  );
}
