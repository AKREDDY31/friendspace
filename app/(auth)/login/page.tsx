"use client";

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/browser';

export default function LoginPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('registered') === '1') {
      const email = params.get('email');
      setInfo(
        email
          ? `Registration successful for ${email}. If email confirmation is enabled, verify your email first.`
          : 'Registration successful. If email confirmation is enabled, verify your email first.'
      );
    }
  }, []);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        router.replace('/dashboard');
      }
    });
  }, [router, supabase]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);

    const form = new FormData(e.currentTarget);
    const email = String(form.get('email')).trim().toLowerCase();
    const password = String(form.get('password'));

    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      const message = error.message.toLowerCase();
      if (message.includes('invalid login credentials')) {
        setError('Invalid email or password.');
      } else if (message.includes('rate limit')) {
        setError('Too many login attempts from Supabase. Please wait and try again.');
      } else {
        setError(error.message);
      }
      setLoading(false);
      return;
    }

    router.push('/dashboard');
    setLoading(false);
  }

  return (
    <main className="mx-auto max-w-xl p-6 md:p-10">
      <section className="card glow-card p-8">
        <h1 className="text-2xl font-black">Welcome back</h1>
        <form className="mt-6 space-y-3" onSubmit={onSubmit}>
          <input className="input" name="email" type="email" placeholder="Email" required />
          <input className="input" name="password" type="password" placeholder="Password" required />
          {info && <p className="text-sm text-teal-700">{info}</p>}
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button className="btn-primary w-full" disabled={loading}>
            {loading ? 'Signing in...' : 'Login'}
          </button>
          <p className="text-xs text-ink/60">
            <Link href="/forgot-password" className="underline">
              Forgot password?
            </Link>
          </p>
          <p className="text-xs text-ink/55">
            New here?{' '}
            <Link href="/register" className="underline">
              Create account
            </Link>
          </p>
        </form>
      </section>
    </main>
  );
}
