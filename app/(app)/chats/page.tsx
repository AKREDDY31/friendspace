"use client";

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/browser';

type ConversationRow = {
  id: string;
  user_a: string;
  user_b: string;
  created_at: string;
};

type ProfileRow = {
  id: string;
  name: string;
  avatar_url: string | null;
};

type MessageRow = {
  body: string | null;
  image_url: string | null;
  created_at: string;
};

type ChatCard = {
  id: string;
  otherUserId: string;
  otherName: string;
  otherAvatar: string | null;
  lastText: string;
  lastAt: string | null;
};

export default function ChatsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [rows, setRows] = useState<ChatCard[]>([]);
  const [friends, setFriends] = useState<ProfileRow[]>([]);
  const [notice, setNotice] = useState('');

  async function load() {
    const { data: userRes } = await supabase.auth.getUser();
    const me = userRes.user?.id;
    if (!me) return;

    const { data: convs, error } = await supabase
      .from('conversations')
      .select('id, user_a, user_b, created_at')
      .or(`user_a.eq.${me},user_b.eq.${me}`)
      .order('created_at', { ascending: false });

    if (error) {
      setNotice(error.message);
      return;
    }

    const convRows = (convs as ConversationRow[]) || [];
    const otherIds = convRows.map((c) => (c.user_a === me ? c.user_b : c.user_a));

    const convIds = convRows.map((c) => c.id);
    if (convIds.length) {
      await supabase
        .from('messages')
        .update({ delivery_status: 'delivered' })
        .neq('sender_id', me)
        .eq('delivery_status', 'sent')
        .in('conversation_id', convIds);
    }

    let profileMap = new Map<string, ProfileRow>();
    if (otherIds.length) {
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, name, avatar_url')
        .in('id', otherIds);
      profileMap = new Map(((profiles as ProfileRow[]) || []).map((p) => [p.id, p]));
    }

    const built: ChatCard[] = [];
    for (const c of convRows) {
      const otherId = c.user_a === me ? c.user_b : c.user_a;
      const profile = profileMap.get(otherId);
      const { data: latest } = await supabase
        .from('messages')
        .select('body, image_url, created_at')
        .eq('conversation_id', c.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const last = latest as MessageRow | null;
      built.push({
        id: c.id,
        otherUserId: otherId,
        otherName: profile?.name || 'Unknown user',
        otherAvatar: profile?.avatar_url || null,
        lastText: last ? (last.body || (last.image_url ? 'Image' : 'Message')) : 'No messages yet',
        lastAt: last?.created_at || null,
      });
    }

    setRows(built);

    const { data: followingRows } = await supabase
      .from('follows')
      .select('following_id')
      .eq('follower_id', me);
    const followingIds = ((followingRows as any[]) || []).map((x) => x.following_id);
    if (!followingIds.length) {
      setFriends([]);
      return;
    }

    const { data: followerRows } = await supabase
      .from('follows')
      .select('follower_id')
      .eq('following_id', me)
      .in('follower_id', followingIds);
    const followerSet = new Set(((followerRows as any[]) || []).map((x) => x.follower_id));
    const mutualIds = followingIds.filter((id: string) => followerSet.has(id));

    if (!mutualIds.length) {
      setFriends([]);
      return;
    }

    const { data: friendProfiles } = await supabase
      .from('profiles')
      .select('id, name, avatar_url')
      .in('id', mutualIds);
    setFriends((friendProfiles as ProfileRow[]) || []);
  }

  useEffect(() => {
    load();
    const channel = supabase
      .channel('chats-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, () => load())
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function openChatWith(userId: string) {
    const { data, error } = await supabase.rpc('ensure_conversation', { target_user_id: userId });
    if (error) {
      setNotice(
        error.message.includes('follow')
          ? 'Both users must follow each other to start chat.'
          : error.message
      );
      return;
    }
    window.location.href = `/chat/${data}`;
  }

  return (
    <main className="mx-auto max-w-6xl p-4 md:p-8">
      <section className="card glow-card p-4 md:p-6">
        <h1 className="text-2xl font-black">Chats</h1>
        {notice && <p className="mt-2 text-sm text-red-600">{notice}</p>}

        <div className="mt-4 grid gap-4 md:grid-cols-[290px_1fr]">
          <aside className="rounded-2xl border border-black/10 bg-white p-3">
              <p className="mb-2 text-sm font-bold">Friends</p>
              <div className="space-y-2">
              {friends.map((u) => (
                <button
                  key={u.id}
                  className="flex w-full items-center gap-2 rounded-xl border border-black/10 p-2 text-left transition hover:border-black/30"
                  onClick={() => openChatWith(u.id)}
                >
                  <img
                    src={u.avatar_url || 'https://placehold.co/40x40'}
                    alt={u.name}
                    className="h-10 w-10 rounded-full object-cover"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{u.name}</p>
                    <p className="text-xs text-black/60">Start chat</p>
                  </div>
                </button>
              ))}
              {!friends.length && (
                <p className="text-xs text-black/55">No friends yet (mutual follow required).</p>
              )}
            </div>
          </aside>

          <div className="space-y-3">
            {rows.map((r) => (
              <Link
                href={`/chat/${r.id}`}
                key={r.id}
                className="flex items-center gap-3 rounded-2xl border border-black/10 bg-white p-3 transition hover:border-black/25"
              >
                <img
                  src={r.otherAvatar || 'https://placehold.co/56x56'}
                  alt={r.otherName}
                  className="h-14 w-14 rounded-full object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{r.otherName}</p>
                  <p className="truncate text-sm text-black/65">{r.lastText}</p>
                </div>
                <p className="text-xs text-black/50">
                  {r.lastAt ? new Date(r.lastAt).toLocaleTimeString() : ''}
                </p>
              </Link>
            ))}
            {!rows.length && (
              <p className="rounded-xl border border-black/10 bg-white p-3 text-sm text-black/60">
                No chats yet. Start from the Friends list.
              </p>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
