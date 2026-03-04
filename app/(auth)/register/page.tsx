"use client";

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/browser';
import Link from 'next/link';

export default function RegisterPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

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
    const confirmPassword = String(form.get('confirmPassword'));
    const secretCode = String(form.get('secretCode')).trim().toLowerCase();
    const confirmSecretCode = String(form.get('confirmSecretCode')).trim().toLowerCase();
    const name = String(form.get('name'));
    const age = Number(form.get('age'));
    const gender = String(form.get('gender'));
    const bio = String(form.get('bio') || '');
    const lookingFor = String(form.get('lookingFor') || 'Friends');
    const city = String(form.get('city') || '');
    const interests = String(form.get('interests') || '');
    const acceptedPolicies = form.get('policy') === 'on';

    if (password !== confirmPassword) {
      setError('Password and confirm password must match.');
      setLoading(false);
      return;
    }

    if (!secretCode || secretCode.length < 4) {
      setError('Secret code must be at least 4 characters.');
      setLoading(false);
      return;
    }

    if (secretCode !== confirmSecretCode) {
      setError('Secret code and confirm secret code must match.');
      setLoading(false);
      return;
    }

    if (!acceptedPolicies) {
      setError('You must accept community policies.');
      setLoading(false);
      return;
    }

    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password,
        name,
        age,
        gender,
        bio,
        lookingFor,
        city,
        interests,
        secretCode,
        acceptedPolicies,
      }),
    });
    const data = (await res.json()) as { error?: string; message?: string };

    if (!res.ok) {
      setError(data.error ?? 'Unable to create account right now.');
      setLoading(false);
      return;
    }

    setInfo(data.message ?? 'Registration successful. Redirecting to login...');
    setTimeout(() => {
      router.push(`/login?registered=1&email=${encodeURIComponent(email)}`);
    }, 900);
    setLoading(false);
  }

  return (
    <main className="mx-auto max-w-xl p-6 md:p-10">
      <section className="card glow-card p-8">
        <h1 className="text-2xl font-black">Create your account</h1>
        <form className="mt-6 space-y-3" onSubmit={onSubmit}>
          <input className="input" name="name" placeholder="Name" required />
          <input className="input" name="email" type="email" placeholder="Email" required />
          <input
            className="input"
            name="password"
            type="password"
            placeholder="Password"
            required
            minLength={6}
          />
          <input
            className="input"
            name="confirmPassword"
            type="password"
            placeholder="Confirm password"
            required
            minLength={6}
          />
          <input
            className="input"
            name="secretCode"
            type="text"
            placeholder="Secret code (for password reset)"
            required
            minLength={4}
          />
          <input
            className="input"
            name="confirmSecretCode"
            type="text"
            placeholder="Confirm secret code"
            required
            minLength={4}
          />
          <input
            className="input"
            name="age"
            type="number"
            placeholder="Age"
            required
            min={18}
            max={99}
          />
          <select className="input" name="gender" required defaultValue="">
            <option value="" disabled>
              Select gender
            </option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
            <option value="Non-binary">Non-binary</option>
            <option value="Prefer not to say">Prefer not to say</option>
          </select>
          <textarea className="input" name="bio" placeholder="Short bio" rows={3} />
          <input className="input" name="city" placeholder="City (optional)" />
          <select className="input" name="lookingFor" defaultValue="Friends">
            <option>Friends</option>
            <option>Dating</option>
            <option>Serious relationship</option>
            <option>Networking</option>
          </select>
          <input
            className="input"
            name="interests"
            placeholder="Interests (comma separated, e.g. music, movies, travel)"
          />
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="policy" className="mt-1" />
            <span>
              I accept the{' '}
              <Link href="/policies" className="underline">
                community policies
              </Link>
              .
            </span>
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {info && <p className="text-sm text-teal-700">{info}</p>}
          <button className="btn-primary w-full" disabled={loading}>
            {loading ? 'Creating...' : 'Create account'}
          </button>
          <p className="text-xs text-ink/55">
            Already have an account?{' '}
            <Link href="/login" className="underline">
              Login here
            </Link>
            .
          </p>
        </form>
      </section>
    </main>
  );
}
