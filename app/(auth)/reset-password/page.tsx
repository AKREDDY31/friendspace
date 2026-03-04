"use client";

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/browser';

export default function ResetPasswordPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [checkingLink, setCheckingLink] = useState(true);

  useEffect(() => {
    let active = true;

    const bootstrap = async () => {
      const hash = window.location.hash.startsWith('#')
        ? window.location.hash.slice(1)
        : window.location.hash;
      const hashParams = new URLSearchParams(hash);
      const queryParams = new URLSearchParams(window.location.search);

      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');
      const code = queryParams.get('code');

      if (accessToken && refreshToken) {
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (sessionError && active) {
          setError('This reset link is invalid or expired. Request a new one.');
        }
      } else if (code) {
        const { error: codeError } = await supabase.auth.exchangeCodeForSession(code);
        if (codeError && active) {
          setError('This reset link is invalid or expired. Request a new one.');
        }
      }

      if (active) setCheckingLink(false);
    };

    bootstrap();
    return () => {
      active = false;
    };
  }, [supabase]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);

    const form = new FormData(e.currentTarget);
    const password = String(form.get('password'));
    const confirmPassword = String(form.get('confirmPassword'));

    if (password !== confirmPassword) {
      setError('Password and confirm password must match.');
      setLoading(false);
      return;
    }

    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    setInfo('Password updated successfully. Redirecting to login...');
    setLoading(false);
    setTimeout(() => router.push('/login'), 900);
  }

  return (
    <main className="mx-auto max-w-xl p-6 md:p-10">
      <section className="card glow-card p-8">
        <h1 className="text-2xl font-black">Set new password</h1>
        <p className="mt-2 text-sm text-ink/65">
          Open this page from the reset link sent to your email.
        </p>

        <form className="mt-6 space-y-3" onSubmit={onSubmit}>
          <input
            className="input"
            name="password"
            type="password"
            placeholder="New password"
            required
            minLength={6}
            disabled={checkingLink}
          />
          <input
            className="input"
            name="confirmPassword"
            type="password"
            placeholder="Confirm new password"
            required
            minLength={6}
            disabled={checkingLink}
          />
          {checkingLink && <p className="text-sm text-ink/60">Validating reset link...</p>}
          {error && <p className="text-sm text-red-600">{error}</p>}
          {info && <p className="text-sm text-teal-700">{info}</p>}
          <button className="btn-primary w-full" disabled={loading || checkingLink}>
            {loading ? 'Updating...' : 'Update password'}
          </button>
          <p className="text-xs text-ink/55">
            Back to{' '}
            <Link href="/login" className="underline">
              login
            </Link>
            .
          </p>
        </form>
      </section>
    </main>
  );
}
