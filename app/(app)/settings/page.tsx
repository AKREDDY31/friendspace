"use client";

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/browser';

type BlockRow = {
  blocked_id: string;
  created_at: string;
};

type ProfileRow = {
  id: string;
  name: string;
  avatar_url: string | null;
};

export default function SettingsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [notice, setNotice] = useState('');
  const [blocked, setBlocked] = useState<ProfileRow[]>([]);

  async function loadBlocked() {
    const { data, error } = await supabase
      .from('blocked_users')
      .select('blocked_id, created_at')
      .order('created_at', { ascending: false });

    if (error) {
      setNotice(error.message);
      return;
    }

    const ids = ((data as BlockRow[]) || []).map((x) => x.blocked_id);
    if (!ids.length) {
      setBlocked([]);
      return;
    }

    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, name, avatar_url')
      .in('id', ids);
    setBlocked((profiles as ProfileRow[]) || []);
  }

  async function unblock(userId: string) {
    if (!confirm('Unblock this user?')) return;
    const { error } = await supabase
      .from('blocked_users')
      .delete()
      .eq('blocked_id', userId);
    setNotice(error ? error.message : 'User unblocked.');
    await loadBlocked();
  }

  useEffect(() => {
    loadBlocked();
  }, []);

  return (
    <main className="mx-auto max-w-4xl p-6 md:p-10">
      <section className="card glow-card p-6">
        <h1 className="text-2xl font-black">Settings</h1>
        {notice && <p className="mt-2 text-sm text-ink/70">{notice}</p>}

        <div className="mt-6 rounded-2xl border border-black/10 bg-white p-4">
          <h2 className="text-lg font-bold">Blocked users</h2>
          <p className="mt-1 text-sm text-black/60">
            You can unblock people anytime.
          </p>

          <div className="mt-3 space-y-2">
            {blocked.map((u) => (
              <div
                key={u.id}
                className="flex items-center justify-between rounded-xl border border-black/10 p-3"
              >
                <div className="flex items-center gap-3">
                  <img
                    src={u.avatar_url || 'https://placehold.co/40x40'}
                    alt={u.name}
                    className="h-10 w-10 rounded-full object-cover"
                  />
                  <p className="font-semibold">{u.name}</p>
                </div>
                <button className="btn-secondary" onClick={() => unblock(u.id)}>
                  Unblock
                </button>
              </div>
            ))}
            {!blocked.length && <p className="text-sm text-black/60">No blocked users.</p>}
          </div>
        </div>
      </section>
    </main>
  );
}
