"use client";

import Link from 'next/link';

export default function PoliciesPage() {
  return (
    <main className="mx-auto max-w-4xl p-6 md:p-10">
      <section className="card glow-card p-8">
        <h1 className="text-3xl font-black">Community Policies & Behavior Guide</h1>
        <p className="mt-3 text-ink/75">
          You must accept these rules to use FriendSpace. Breaking rules may result in account
          suspension.
        </p>

        <ul className="mt-6 space-y-3 text-sm leading-6 text-ink/85">
          <li>1. Consent first: Do not start DM without accepted request.</li>
          <li>2. No harassment, threats, hate speech, or repeated unwanted contact.</li>
          <li>3. No explicit, abusive, or illegal media/content.</li>
          <li>4. Do not impersonate others or provide false harmful identity details.</li>
          <li>5. Respect privacy. Do not share someone&apos;s personal info without permission.</li>
          <li>6. No scams, spam, or commercial solicitation.</li>
          <li>7. Report unsafe behavior immediately and disengage.</li>
          <li>8. Be kind, clear, and respectful in all conversations.</li>
        </ul>

        <div className="mt-7 flex gap-3">
          <Link href="/register" className="btn-primary">
            Accept & Register
          </Link>
          <Link href="/" className="btn-secondary">
            Back
          </Link>
        </div>
      </section>
    </main>
  );
}
