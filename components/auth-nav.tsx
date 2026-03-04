"use client";

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/browser';

export default function AuthNav() {
  const supabase = useMemo(() => createClient(), []);
  const [isAuthed, setIsAuthed] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setIsAuthed(Boolean(data.session));
      setSessionReady(true);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsAuthed(Boolean(session));
      setSessionReady(true);
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, [supabase]);

  useEffect(() => {
    if (!isAuthed) return;

    async function loadUnread() {
      const { count, error } = await supabase
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('is_read', false);
      if (error) {
        setUnread(0);
        return;
      }
      setUnread(count || 0);
    }

    loadUnread();
    const timer = setInterval(loadUnread, 8000);
    return () => clearInterval(timer);
  }, [isAuthed, supabase]);

  async function logout() {
    await supabase.auth.signOut();
    window.location.href = '/login';
  }

  if (!sessionReady) {
    return <div className="h-10 w-36 sm:w-44" />;
  }

  if (!isAuthed) {
    return (
      <div className="flex items-center gap-2 text-xs font-medium sm:text-sm">
        <Link href="/login" className="btn-secondary">
          Login
        </Link>
        <Link href="/register" className="btn-primary">
          Register
        </Link>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 text-xs font-medium sm:text-sm">
      <Link href="/dashboard">Dashboard</Link>
      <Link href="/chats">Chats</Link>
      <Link href="/requests">Requests</Link>
      <Link href="/notifications" className="relative">
        Notifications
        {unread > 0 && (
          <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] text-white">
            *
          </span>
        )}
      </Link>
      <Link href="/profile">Profile</Link>
      <Link href="/settings">Settings</Link>
      <button className="btn-secondary" onClick={logout}>
        Logout
      </button>
    </div>
  );
}
