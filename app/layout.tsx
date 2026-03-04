import type { Metadata } from 'next';
import './globals.css';
import Link from 'next/link';
import AuthNav from '@/components/auth-nav';

export const metadata: Metadata = {
  title: 'FriendSpace',
  description: 'Consent-first social chat app',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="sticky top-0 z-20 border-b border-black/5 bg-white/75 backdrop-blur">
          <nav className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-3 py-3 sm:px-4">
            <Link href="/" className="text-lg font-black tracking-tight">
              FriendSpace
            </Link>
            <div className="max-w-[70vw] overflow-x-auto">
              <AuthNav />
            </div>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
