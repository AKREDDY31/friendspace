"use client";

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/browser';

const slides = [
  {
    title: 'Discover real people nearby',
    body: 'See active profiles, follow with consent, and connect only when both people are interested.',
    accent: 'from-rose-100 to-orange-100',
  },
  {
    title: 'Chat with modern controls',
    body: 'Live sync messages, delivery ticks, image sharing, block and privacy-first safety tools.',
    accent: 'from-cyan-100 to-sky-100',
  },
  {
    title: 'Built for respectful connection',
    body: 'Clean feed, simple requests, profile insights and smooth mobile-friendly experience.',
    accent: 'from-amber-100 to-rose-100',
  },
  {
    title: 'Safety-first by design',
    body: 'Only mutual connections can chat. You can block, unfollow, and control who interacts with you anytime.',
    accent: 'from-emerald-100 to-teal-100',
  },
  {
    title: 'Your privacy stays yours',
    body: 'Private profile controls, secure authentication, and consent-led interactions help protect your identity.',
    accent: 'from-violet-100 to-indigo-100',
  },
  {
    title: 'Why people choose FriendSpace',
    body: 'Real profiles, intentional matching flow, modern chat UX, and safer social discovery in one place.',
    accent: 'from-fuchsia-100 to-rose-100',
  },
];

export default function HomePage() {
  const supabase = useMemo(() => createClient(), []);
  const [isAuthed, setIsAuthed] = useState(false);
  const [name, setName] = useState('User');
  const [slide, setSlide] = useState(0);

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      const user = data.user;
      setIsAuthed(Boolean(user));
      if (!user) return;
      const { data: profile } = await supabase.from('profiles').select('name').eq('id', user.id).maybeSingle();
      if (profile?.name) setName(profile.name);
    });
  }, [supabase]);

  useEffect(() => {
    const t = setInterval(() => setSlide((prev) => (prev + 1) % slides.length), 4200);
    return () => clearInterval(t);
  }, []);

  return (
    <main className="min-h-screen p-5 md:p-10">
      <section className="mx-auto max-w-6xl card p-6 md:p-10">
        <p className="mb-3 inline-flex rounded-full bg-coral/10 px-3 py-1 text-sm font-semibold text-coral">
          FriendSpace
        </p>
        {isAuthed && <p className="mb-3 text-sm font-semibold text-black/65">Logged in as {name}</p>}

        <div className={`rounded-3xl border border-black/10 bg-gradient-to-r ${slides[slide].accent} p-6 md:p-8`}>
          <div key={slide} className="slide-in">
            <h1 className="text-3xl font-black tracking-tight md:text-6xl">{slides[slide].title}</h1>
            <p className="mt-4 max-w-3xl text-base text-black/70 md:text-lg">{slides[slide].body}</p>
          </div>
          <div className="mt-5 flex items-center gap-2">
            {slides.map((_, i) => (
              <button
                key={i}
                className={`h-2.5 rounded-full transition-all duration-500 ${i === slide ? 'w-10 bg-black/70' : 'w-2.5 bg-black/25'}`}
                onClick={() => setSlide(i)}
              />
            ))}
          </div>
        </div>

        <div className="mt-8 grid gap-3 sm:grid-cols-3">
          <div className="card p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-black/55">Discovery</p>
            <p className="mt-1 text-sm text-black/75">Filter by age, intent and status. Follow and connect safely.</p>
          </div>
          <div className="card p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-black/55">Live Chat</p>
            <p className="mt-1 text-sm text-black/75">Messages update instantly with seen ticks and media sharing.</p>
          </div>
          <div className="card p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-black/55">Safety</p>
            <p className="mt-1 text-sm text-black/75">Block, unfollow and strict behavior policies.</p>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          {!isAuthed ? (
            <>
              <Link href="/register" className="btn-primary">Create account</Link>
              <Link href="/login" className="btn-secondary">Login</Link>
              <Link href="/login" className="btn-secondary">Explore users</Link>
            </>
          ) : (
            <Link href="/dashboard" className="btn-primary">Explore users</Link>
          )}
        </div>
      </section>
    </main>
  );
}
