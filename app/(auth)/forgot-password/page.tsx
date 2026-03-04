"use client";

import { FormEvent, useState } from 'react';
import Link from 'next/link';

export default function ForgotPasswordPage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);

    const form = new FormData(e.currentTarget);
    const email = String(form.get('email')).trim().toLowerCase();
    const secretCode = String(form.get('secretCode')).trim().toLowerCase();
    const password = String(form.get('password'));
    const confirmPassword = String(form.get('confirmPassword'));

    if (!secretCode || secretCode.length < 4) {
      setError('Please enter your secret code.');
      setLoading(false);
      return;
    }

    if (password !== confirmPassword) {
      setError('Password and confirm password must match.');
      setLoading(false);
      return;
    }

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, secretCode, password }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setError(data.error ?? 'Unable to reset password right now.');
        setLoading(false);
        return;
      }

      setInfo(data.message ?? 'Password updated. You can login with your new password.');
      setLoading(false);
    } catch {
      setError('Reset request failed. Restart server and try again.');
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-xl p-6 md:p-10">
      <section className="card glow-card p-8">
        <h1 className="text-2xl font-black">Forgot password</h1>
        <p className="mt-2 text-sm text-ink/65">
          Enter your email, secret code, and set a new password.
        </p>

        <form className="mt-6 space-y-3" onSubmit={onSubmit}>
          <input className="input" name="email" type="email" placeholder="Email" required />
          <input
            className="input"
            name="secretCode"
            type="text"
            placeholder="Secret code"
            required
            minLength={4}
          />
          <input
            className="input"
            name="password"
            type="password"
            placeholder="New password"
            required
            minLength={6}
          />
          <input
            className="input"
            name="confirmPassword"
            type="password"
            placeholder="Confirm new password"
            required
            minLength={6}
          />
          {error && <p className="text-sm text-red-600">{error}</p>}
          {info && <p className="text-sm text-teal-700">{info}</p>}
          <button className="btn-primary w-full" disabled={loading}>
            {loading ? 'Updating...' : 'Reset password'}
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
