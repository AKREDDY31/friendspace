"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/browser';

type ChatMessage = {
  id: string;
  sender_id: string;
  body: string | null;
  image_url: string | null;
  delivery_status: 'sent' | 'delivered' | 'seen';
  edited_at: string | null;
  deleted_for_everyone: boolean;
  created_at: string;
};

type FriendRow = {
  id: string;
  name: string;
  avatar_url: string | null;
};

export default function ChatPage({ params }: { params: { conversationId: string } }) {
  const supabase = useMemo(() => createClient(), []);
  const conversationId = params.conversationId;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const myUserIdRef = useRef<string | null>(null);
  const lastMessageHashRef = useRef<string>('');
  const privacyAlertCooldownRef = useRef(0);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [friends, setFriends] = useState<FriendRow[]>([]);
  const [myUserId, setMyUserId] = useState<string | null>(null);
  const [myName, setMyName] = useState('User');
  const [otherUserId, setOtherUserId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [uploading, setUploading] = useState(false);
  const [connected, setConnected] = useState<'connected' | 'connecting' | 'polling'>('connecting');

  function showToast(text: string) {
    setToast(text);
    setTimeout(() => setToast(null), 2200);
  }

  function TickIcon({ className = '' }: { className?: string }) {
    return (
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" className={className}>
        <path
          d="M3 8.5l2.2 2.2L13 3.8"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  function ticks(status: ChatMessage['delivery_status']) {
    if (status === 'sent') {
      return (
        <span className="inline-flex items-center text-black/55" aria-label="Sent">
          <TickIcon />
        </span>
      );
    }
    return (
      <span
        className={`inline-flex items-center ${status === 'seen' ? 'text-sky-600' : 'text-black/55'}`}
        aria-label={status}
      >
        <TickIcon />
        <TickIcon className="-ml-1" />
      </span>
    );
  }

  async function emitSystemMessage(body: string) {
    if (!body.trim()) return;
    await supabase.from('messages').insert({
      conversation_id: conversationId,
      body,
    });
  }

  async function privacyAlert(text: string) {
    const now = Date.now();
    if (now - privacyAlertCooldownRef.current < 60000) return;
    privacyAlertCooldownRef.current = now;
    await emitSystemMessage(`Privacy alert: ${text}`);
  }

  async function loadFriends(userId: string) {
    const { data: followingRows } = await supabase
      .from('follows')
      .select('following_id')
      .eq('follower_id', userId);
    const followingIds = ((followingRows as any[]) || []).map((x) => x.following_id);
    if (!followingIds.length) return setFriends([]);

    const { data: followerRows } = await supabase
      .from('follows')
      .select('follower_id')
      .eq('following_id', userId)
      .in('follower_id', followingIds);
    const followerSet = new Set(((followerRows as any[]) || []).map((x) => x.follower_id));
    const mutualIds = followingIds.filter((id: string) => followerSet.has(id));
    if (!mutualIds.length) return setFriends([]);

    const { data } = await supabase.from('profiles').select('id, name, avatar_url').in('id', mutualIds);
    setFriends((data as FriendRow[]) || []);
  }

  async function loadConversationInfo(userId: string) {
    const { data: conv } = await supabase
      .from('conversations')
      .select('user_a, user_b')
      .eq('id', conversationId)
      .single();
    if (!conv) return;

    setOtherUserId(conv.user_a === userId ? conv.user_b : conv.user_a);
  }

  async function markIncomingSeen(rows: ChatMessage[]) {
    const me = myUserIdRef.current;
    if (!me) return;
    const seenIds = rows
      .filter((m) => m.sender_id !== me && m.delivery_status !== 'seen')
      .map((m) => m.id);
    if (!seenIds.length) return;
    await supabase.from('messages').update({ delivery_status: 'seen' }).in('id', seenIds);
  }

  async function loadMessages() {
    const { data, error } = await supabase
      .from('messages')
      .select(
        'id, sender_id, body, image_url, delivery_status, edited_at, deleted_for_everyone, created_at'
      )
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });

    if (error) {
      setNotice(error.message);
      return;
    }

    let rows = (data as ChatMessage[]) || [];
    const me = myUserIdRef.current;
    if (me) {
      const { data: hidden } = await supabase
        .from('message_hidden')
        .select('message_id')
        .eq('user_id', me);
      const hiddenSet = new Set(((hidden as any[]) || []).map((x) => x.message_id));
      rows = rows.filter((m) => !hiddenSet.has(m.id));
    }

    const hash = rows.map((x) => x.id).join('|');
    if (hash !== lastMessageHashRef.current) {
      lastMessageHashRef.current = hash;
      setMessages(rows);
    }
    await markIncomingSeen(rows);
  }

  async function sendText(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setDraft('');

    const { data, error } = await supabase
      .from('messages')
      .insert({ conversation_id: conversationId, body })
      .select(
        'id, sender_id, body, image_url, delivery_status, edited_at, deleted_for_everyone, created_at'
      )
      .single();
    if (error) {
      setNotice(error.message);
      setDraft(body);
      return;
    }
    if (data) setMessages((prev) => [...prev, data as ChatMessage]);
  }

  async function onImage(file: File | null) {
    if (!file) return;
    setUploading(true);
    const ext = file.name.split('.').pop() || 'jpg';
    const path = `${conversationId}/${Date.now()}.${ext}`;

    const { error: uploadError } = await supabase.storage.from('chat-images').upload(path, file, {
      upsert: false,
    });
    if (uploadError) {
      setNotice(uploadError.message);
      setUploading(false);
      return;
    }

    const { data: pub } = supabase.storage.from('chat-images').getPublicUrl(path);
    const { data, error } = await supabase
      .from('messages')
      .insert({ conversation_id: conversationId, image_url: pub.publicUrl })
      .select(
        'id, sender_id, body, image_url, delivery_status, edited_at, deleted_for_everyone, created_at'
      )
      .single();
    if (error) setNotice(error.message);
    if (data) setMessages((prev) => [...prev, data as ChatMessage]);
    setUploading(false);
  }

  async function editMessage(msg: ChatMessage) {
    if (msg.sender_id !== myUserId || msg.deleted_for_everyone) return;
    const text = prompt('Edit message:', msg.body || '');
    if (text === null) return;
    const value = text.trim();
    if (!value) return;
    const { error } = await supabase
      .from('messages')
      .update({ body: value, edited_at: new Date().toISOString() })
      .eq('id', msg.id);
    if (error) showToast(error.message);
  }

  async function deleteForMe(msg: ChatMessage) {
    const { error } = await supabase.from('message_hidden').insert({ message_id: msg.id });
    if (error) return showToast(error.message);
    setMessages((prev) => prev.filter((m) => m.id !== msg.id));
  }

  async function deleteForEveryone(msg: ChatMessage) {
    if (msg.sender_id !== myUserId) return;
    if (!confirm('Delete this message for everyone?')) return;
    const { error } = await supabase
      .from('messages')
      .update({
        body: 'This message was deleted',
        image_url: null,
        deleted_for_everyone: true,
        edited_at: new Date().toISOString(),
      })
      .eq('id', msg.id);
    if (error) showToast(error.message);
  }

  async function deleteChat() {
    if (!confirm('Delete this chat permanently?')) return;
    const { error } = await supabase.from('conversations').delete().eq('id', conversationId);
    if (error) return showToast(error.message);
    window.location.href = '/chats';
  }

  async function unfollowOther() {
    if (!otherUserId) return;
    if (!confirm('Unfollow this user?')) return;
    const { error } = await supabase.from('follows').delete().eq('following_id', otherUserId);
    showToast(error ? error.message : 'Unfollowed user.');
  }

  async function blockOther() {
    if (!otherUserId) return;
    if (!confirm('Block this user?')) return;
    const { error } = await supabase.from('blocked_users').insert({ blocked_id: otherUserId });
    if (error) return showToast(error.message);
    showToast('User blocked.');
    window.location.href = '/settings';
  }

  useEffect(() => {
    const init = async () => {
      const { data: authRes } = await supabase.auth.getUser();
      const user = authRes.user;
      const userId = user?.id ?? null;
      setMyUserId(userId);
      myUserIdRef.current = userId;
      if (!userId) return;

      const { data: meProfile } = await supabase
        .from('profiles')
        .select('name')
        .eq('id', userId)
        .maybeSingle();
      if (meProfile?.name) setMyName(meProfile.name);

      await loadFriends(userId);
      await loadConversationInfo(userId);
      await loadMessages();
    };
    init();

    const messageChannel = supabase
      .channel(`room-${conversationId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
        async (payload) => {
          const m = payload.new as ChatMessage;
          setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
          const me = myUserIdRef.current;
          if (me && m.sender_id !== me) {
            await supabase.from('messages').update({ delivery_status: 'seen' }).eq('id', m.id);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          const next = payload.new as ChatMessage;
          setMessages((prev) => prev.map((m) => (m.id === next.id ? next : m)));
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
        (payload) => {
          setMessages((prev) => prev.filter((m) => m.id !== (payload.old as any).id));
        }
      )
      .subscribe((status) => {
        setConnected(status === 'SUBSCRIBED' ? 'connected' : 'polling');
      });

    const convChannel = supabase
      .channel(`conv-${conversationId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'conversations', filter: `id=eq.${conversationId}` },
        async (payload) => {
          await loadMessages();
        }
      )
      .subscribe();

    const polling = setInterval(() => {
      loadMessages();
    }, 1500);

    return () => {
      clearInterval(polling);
      supabase.removeChannel(messageChannel);
      supabase.removeChannel(convChannel);
    };
  }, [conversationId, supabase]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen') {
        privacyAlert(`${myName} attempted screenshot`);
        showToast('Screenshot attempt alert sent.');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [myName]);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  return (
    <main className="mx-auto max-w-5xl p-4 md:p-8">
      <section className="card overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 bg-white px-4 py-3">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-black">Chat</h1>
            <span className={`pill ${connected === 'connected' ? 'bg-emerald-50 text-emerald-700' : ''}`}>
              {connected === 'connected' ? 'Live' : 'Syncing'}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary" onClick={unfollowOther}>Unfollow</button>
            <button className="btn-secondary" onClick={blockOther}>Block</button>
            <button className="btn-secondary" onClick={deleteChat}>Delete chat</button>
            <Link href="/chats" className="btn-secondary">Back</Link>
          </div>
        </div>

        <div className="grid md:grid-cols-[260px_1fr]">
          <aside className="border-r border-black/10 bg-white p-3">
            <p className="mb-2 text-sm font-bold">Friends</p>
            <div className="space-y-2">
              {friends.map((f) => (
                <button
                  key={f.id}
                  className={`flex w-full items-center gap-2 rounded-xl border p-2 text-left transition ${
                    f.id === otherUserId ? 'border-black/35 bg-black/[0.04]' : 'border-black/10 hover:border-black/30'
                  }`}
                  onClick={async () => {
                    const { data, error } = await supabase.rpc('ensure_conversation', { target_user_id: f.id });
                    if (error) return showToast(error.message);
                    window.location.href = `/chat/${data}`;
                  }}
                >
                  <img src={f.avatar_url || 'https://placehold.co/36x36'} alt={f.name} className="h-9 w-9 rounded-full object-cover" />
                  <p className="truncate text-sm font-semibold">{f.name}</p>
                </button>
              ))}
              {!friends.length && <p className="text-xs text-black/55">No friends yet (mutual follow required).</p>}
            </div>
          </aside>

          <div className="bg-gradient-to-br from-[#efeae2] to-[#f4f0ea] p-3 sm:p-4">
            {notice && <p className="mb-2 text-sm text-red-600">{notice}</p>}
            {toast && <p className="mb-2 rounded-lg bg-black px-3 py-2 text-sm text-white">{toast}</p>}

            <div className="h-[56vh] space-y-2 overflow-y-auto rounded-2xl border border-black/10 bg-[#e5ddd5] p-3 sm:p-4">
              {messages.map((m) => {
                const mine = m.sender_id === myUserId;
                const isSystem = !!m.body && /Privacy alert:/i.test(m.body);
                if (isSystem) {
                  return (
                    <div key={m.id} className="flex justify-center">
                      <p className="rounded-full bg-black px-3 py-1 text-xs text-white">{m.body}</p>
                    </div>
                  );
                }

                return (
                  <div key={m.id} className={`message-pop flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[82%] rounded-2xl px-3 py-2 shadow-sm ${mine ? 'bg-[#dcf8c6]' : 'bg-white'}`}>
                      {m.deleted_for_everyone ? (
                        <p className="text-[14px] italic text-black/55">This message was deleted</p>
                      ) : (
                        <>
                          {m.body && <p className="text-[15px]">{m.body}</p>}
                          {m.image_url && (
                            <img src={m.image_url} alt="Chat image" className="mt-2 max-h-60 rounded-lg object-cover" loading="lazy" decoding="async" />
                          )}
                        </>
                      )}

                      <div className="mt-1 flex items-center justify-end gap-2 text-[11px] text-black/50">
                        {m.edited_at && !m.deleted_for_everyone && <span>edited</span>}
                        <span>{new Date(m.created_at).toLocaleTimeString()}</span>
                        {mine && ticks(m.delivery_status)}
                      </div>

                      <div className="mt-1 flex justify-end gap-2 text-[11px]">
                        {!m.deleted_for_everyone && mine && (
                          <>
                            <button className="underline" onClick={() => editMessage(m)}>Edit</button>
                            <button className="underline" onClick={() => deleteForEveryone(m)}>Delete all</button>
                          </>
                        )}
                        <button className="underline" onClick={() => deleteForMe(m)}>Delete for me</button>
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={scrollRef} />
            </div>

            <form className="mt-3 flex gap-2" onSubmit={sendText}>
              <input className="input" name="body" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Type a message" />
              <button className="btn-primary" type="submit">Send</button>
            </form>

            <div className="mt-2">
              <label className="btn-secondary cursor-pointer">
                {uploading ? 'Uploading...' : 'Send image'}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => onImage(e.target.files?.[0] || null)} />
              </label>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
