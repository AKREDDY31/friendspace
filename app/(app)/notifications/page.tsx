"use client";

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/browser';

type NotificationRow = {
  id: string;
  type: string;
  content: string;
  is_read: boolean;
  created_at: string;
  from_user_id: string | null;
};

type ProfileRow = {
  id: string;
  name: string;
  age: number;
  gender: string;
  bio: string | null;
  avatar_url: string | null;
  looking_for: string | null;
};

const iconByType: Record<string, string> = {
  message: 'Message',
  follow: 'Follow',
  general: 'Alert',
};

export default function NotificationsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [notice, setNotice] = useState('');
  const [me, setMe] = useState<string | null>(null);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [pendingRequestSenders, setPendingRequestSenders] = useState<Set<string>>(new Set());
  const [followingSet, setFollowingSet] = useState<Set<string>>(new Set());

  async function load() {
    const { data: meRes } = await supabase.auth.getUser();
    const current = meRes.user?.id ?? null;
    setMe(current);
    if (!current) return;

    const [{ data, error }, { data: pending }, { data: following }] = await Promise.all([
      supabase
        .from('notifications')
        .select('id, type, content, is_read, created_at, from_user_id')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('friend_requests')
        .select('sender_id')
        .eq('receiver_id', current)
        .eq('status', 'pending'),
      supabase.from('follows').select('following_id').eq('follower_id', current),
    ]);

    if (error) {
      setNotice(error.message);
      return;
    }

    const rows = (data as NotificationRow[]) || [];
    setItems(rows);

    const senderSet = new Set(((pending as any[]) || []).map((x) => x.sender_id));
    setPendingRequestSenders(senderSet);
    setFollowingSet(new Set(((following as any[]) || []).map((x) => x.following_id)));

    const fromIds = Array.from(new Set(rows.map((x) => x.from_user_id).filter(Boolean))) as string[];
    if (!fromIds.length) {
      setProfilesById({});
      return;
    }

    const { data: profData } = await supabase
      .from('profiles')
      .select('id, name, age, gender, bio, avatar_url, looking_for')
      .in('id', fromIds);
    const map: Record<string, ProfileRow> = {};
    ((profData as ProfileRow[]) || []).forEach((p) => {
      map[p.id] = p;
    });
    setProfilesById(map);
  }

  async function markAllRead() {
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('is_read', false);
    setNotice(error ? error.message : 'All notifications marked as read.');
    await load();
  }

  async function clearRead() {
    const { error } = await supabase
      .from('notifications')
      .delete()
      .eq('is_read', true);
    setNotice(error ? error.message : 'Read notifications cleared.');
    await load();
  }

  async function acceptFromNotification(senderId: string) {
    if (!me) return;

    const { error: updateErr } = await supabase
      .from('friend_requests')
      .update({ status: 'accepted' })
      .eq('receiver_id', me)
      .eq('sender_id', senderId)
      .eq('status', 'pending');
    if (updateErr) {
      setNotice(updateErr.message);
      return;
    }

    const { error: followErr } = await supabase.from('follows').upsert(
      { follower_id: me, following_id: senderId },
      { onConflict: 'follower_id,following_id' }
    );
    if (followErr) {
      setNotice(followErr.message);
      return;
    }

    await supabase.from('notifications').insert({
      to_user_id: senderId,
      type: 'follow',
      content: 'accepted your follow request',
    });

    setNotice('Request accepted. You can now message.');
    await load();
  }

  async function messageFromNotification(senderId: string) {
    const { data, error } = await supabase.rpc('ensure_conversation', { target_user_id: senderId });
    if (error) {
      setNotice(
        error.message.includes('follow')
          ? 'Follow back first to start messaging.'
          : error.message
      );
      return;
    }
    window.location.href = `/chat/${data}`;
  }

  useEffect(() => {
    load();
  }, []);

  const unreadCount = items.filter((x) => !x.is_read).length;

  return (
    <main className="mx-auto max-w-4xl p-6 md:p-10">
      <section className="card glow-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black">Notifications</h1>
            <p className="text-sm text-black/65">{unreadCount} unread</p>
          </div>
          <div className="flex gap-2">
            <button className="btn-secondary" onClick={clearRead}>
              Clear read
            </button>
            <button className="btn-primary" onClick={markAllRead}>
              Mark all read
            </button>
          </div>
        </div>
        {notice && <p className="mt-2 text-sm text-ink/70">{notice}</p>}

        <div className="mt-4 space-y-3">
          {items.map((n) => {
            const fromProfile = n.from_user_id ? profilesById[n.from_user_id] : undefined;
            const hasPendingRequest =
              n.type === 'follow' &&
              !!n.from_user_id &&
              pendingRequestSenders.has(n.from_user_id);
            const alreadyFollowingBack =
              !!n.from_user_id && followingSet.has(n.from_user_id);

            return (
              <div
                key={n.id}
                className={`rounded-2xl border p-4 transition ${
                  n.is_read
                    ? 'border-black/10 bg-white'
                    : 'border-rose-200 bg-gradient-to-r from-rose-50 to-orange-50'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <img
                      src={fromProfile?.avatar_url || 'https://placehold.co/44x44'}
                      alt={fromProfile?.name || 'User'}
                      className="h-11 w-11 rounded-full object-cover"
                    />
                    <div>
                      <p className="text-sm font-bold capitalize">{iconByType[n.type] || 'Alert'}</p>
                      <p className="text-sm text-black/85">
                        {fromProfile?.name ? `${fromProfile.name} ` : ''}
                        {n.content}
                      </p>
                      {fromProfile && (
                        <p className="mt-1 text-xs text-black/60">
                          {fromProfile.age} - {fromProfile.gender} - {fromProfile.looking_for || 'Friends'}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-black/55">
                        {new Date(n.created_at).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  {!n.is_read && <span className="pill">New</span>}
                </div>

                {fromProfile && (
                  <div className="mt-3 rounded-xl border border-black/10 bg-black/[0.02] p-3">
                    <p className="text-sm text-black/70">{fromProfile.bio || 'No bio yet.'}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link href={`/users/${fromProfile.id}`} className="btn-secondary">
                        View profile
                      </Link>
                      {hasPendingRequest && !alreadyFollowingBack && (
                        <button
                          className="btn-primary"
                          onClick={() => acceptFromNotification(fromProfile.id)}
                        >
                          Accept
                        </button>
                      )}
                      {alreadyFollowingBack ? (
                        <button
                          className="btn-primary"
                          onClick={() => messageFromNotification(fromProfile.id)}
                        >
                          Message
                        </button>
                      ) : (
                        <button className="btn-secondary" disabled>
                          Follow back to message
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {!items.length && (
            <p className="rounded-xl border border-black/10 bg-white p-3 text-sm text-black/60">
              No notifications yet.
            </p>
          )}
        </div>
      </section>
    </main>
  );
}

