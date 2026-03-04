"use client";

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/browser';

type RequestRow = {
  id: string;
  sender_id: string;
  created_at: string;
  sender: SenderProfile;
};

type SenderProfile = {
  id: string;
  name: string;
  avatar_url: string | null;
  age?: number;
  gender?: string;
  bio?: string | null;
  looking_for?: string | null;
};

export default function RequestsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState<RequestRow[]>([]);
  const [notice, setNotice] = useState('');
  const [me, setMe] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  async function load() {
    const { data: meRes } = await supabase.auth.getUser();
    const current = meRes.user?.id ?? null;
    setMe(current);
    if (!current) {
      setItems([]);
      setNotice('Please login to view requests.');
      return;
    }

    const { data: requests, error } = await supabase
      .from('friend_requests')
      .select('id, sender_id, created_at')
      .eq('receiver_id', current)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (error) {
      setNotice(error.message);
      return;
    }

    const senderIds = (requests || []).map((r) => r.sender_id);
    if (!senderIds.length) {
      setItems([]);
      return;
    }

    const { data: senders, error: sendersError } = await supabase
      .from('profiles')
      .select('id, name, avatar_url, age, gender, bio, looking_for')
      .in('id', senderIds);

    if (sendersError) {
      setNotice(sendersError.message);
      return;
    }

    const senderMap = new Map((senders as SenderProfile[]).map((s) => [s.id, s]));
    const merged = (requests || [])
      .map((r) => ({
        ...r,
        sender: senderMap.get(r.sender_id),
      }))
      .filter((r): r is RequestRow & { sender: SenderProfile } => Boolean(r.sender));

    setItems(merged);
  }

  useEffect(() => {
    load();
  }, []);

  async function act(requestId: string, action: 'accepted' | 'rejected') {
    const row = items.find((x) => x.id === requestId);
    const { error } = await supabase
      .from('friend_requests')
      .update({ status: action })
      .eq('id', requestId);
    if (error) {
      setNotice(error.message);
      return;
    }

    if (action === 'accepted' && row && me) {
      await supabase.from('follows').upsert(
        { follower_id: me, following_id: row.sender_id },
        { onConflict: 'follower_id,following_id' }
      );
      await supabase.from('notifications').insert({
        to_user_id: row.sender_id,
        type: 'follow',
        content: 'accepted your follow request',
      });
    }

    setNotice(action === 'accepted' ? 'Request accepted.' : 'Request rejected.');
    await load();
  }

  async function acceptAndChat(r: RequestRow) {
    const { data: meRes } = await supabase.auth.getUser();
    const current = meRes.user?.id;
    if (!current) {
      setNotice('Please login again.');
      return;
    }

    const { error } = await supabase
      .from('friend_requests')
      .update({ status: 'accepted' })
      .eq('id', r.id);
    if (error) {
      setNotice(error.message);
      return;
    }

    await supabase.from('follows').upsert(
      { follower_id: current, following_id: r.sender_id },
      { onConflict: 'follower_id,following_id' }
    );
    await supabase.from('notifications').insert({
      to_user_id: r.sender_id,
      type: 'follow',
      content: 'accepted your follow request',
    });

    const { data: convId, error: convError } = await supabase.rpc('ensure_conversation', {
      target_user_id: r.sender_id,
    });
    if (convError) {
      setNotice(convError.message);
      return;
    }

    window.location.href = `/chat/${convId}`;
  }

  return (
    <main className="mx-auto max-w-4xl p-6 md:p-10">
      <section className="card glow-card p-6">
        <h1 className="text-2xl font-black">Connection requests</h1>
        {notice && <p className="mt-2 text-sm text-ink/70">{notice}</p>}

        <div className="mt-5 space-y-3">
          {items.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink/10 p-4"
            >
              <button
                className="flex items-center gap-3 text-left"
                onClick={() => setExpandedId(expandedId === r.id ? null : r.id)}
              >
                <img
                  src={r.sender.avatar_url || 'https://placehold.co/48x48'}
                  className="h-12 w-12 rounded-full object-cover"
                  alt={r.sender.name}
                  loading="lazy"
                  decoding="async"
                />
                <div>
                  <p className="font-semibold">{r.sender.name}</p>
                  <p className="text-xs text-ink/70">Wants to connect with you</p>
                </div>
              </button>
              <div className="flex gap-2">
                <button className="btn-primary" onClick={() => act(r.id, 'accepted')}>
                  Accept
                </button>
                <button className="btn-secondary" onClick={() => acceptAndChat(r)}>
                  Accept + Chat
                </button>
                <button className="btn-secondary" onClick={() => act(r.id, 'rejected')}>
                  Reject
                </button>
              </div>
              {expandedId === r.id && (
                <div className="w-full rounded-xl border border-black/10 bg-black/[0.02] p-3 text-sm text-black/75">
                  <p>
                    {r.sender.age ?? '-'} - {r.sender.gender ?? 'Prefer not to say'} -{' '}
                    {r.sender.looking_for ?? 'Friends'}
                  </p>
                  <p className="mt-1">{r.sender.bio || 'No bio yet.'}</p>
                </div>
              )}
            </div>
          ))}
          {!items.length && <p className="text-sm text-ink/60">No pending requests.</p>}
        </div>
      </section>
    </main>
  );
}
