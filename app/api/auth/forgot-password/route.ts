import { createHash } from 'crypto';
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hashSecret = (value: string) => createHash('sha256').update(value).digest('hex');

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = String(body?.email ?? '')
      .trim()
      .toLowerCase();
    const password = String(body?.password ?? '');
    const secretCode = String(body?.secretCode ?? '')
      .trim()
      .toLowerCase();

    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: 'Please enter a valid email.' }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters long.' },
        { status: 400 }
      );
    }
    if (!secretCode || secretCode.length < 4) {
      return NextResponse.json({ error: 'Secret code is required.' }, { status: 400 });
    }

    let admin;
    try {
      admin = createAdminClient();
    } catch {
      return NextResponse.json(
        { error: 'Server is not configured. Add SUPABASE_SERVICE_ROLE_KEY in .env.local.' },
        { status: 500 }
      );
    }

    let page = 1;
    const perPage = 200;
    let user:
      | {
          id: string;
          user_metadata?: { secret_code?: string | null; secret_code_hash?: string | null } | null;
        }
      | null = null;

    while (!user) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      for (const u of data.users) {
        if (u.email?.toLowerCase() === email) {
          user = {
            id: u.id,
            user_metadata: u.user_metadata as
              | { secret_code?: string | null; secret_code_hash?: string | null }
              | null,
          };
          break;
        }
      }

      if (data.users.length < perPage) break;
      page += 1;
    }

    if (!user) {
      return NextResponse.json({
        ok: true,
        message: 'If this email and secret code are valid, password is updated.',
      });
    }

    const savedSecretCode = String(user.user_metadata?.secret_code ?? '')
      .trim()
      .toLowerCase();
    const savedSecretCodeHash = String(user.user_metadata?.secret_code_hash ?? '')
      .trim()
      .toLowerCase();
    const inputHash = hashSecret(secretCode);

    if (!savedSecretCode && !savedSecretCodeHash) {
      return NextResponse.json(
        { error: 'No secret code is set for this account. Please contact support.' },
        { status: 400 }
      );
    }

    const matchesLegacy = savedSecretCode && savedSecretCode === secretCode;
    const matchesHash = savedSecretCodeHash && savedSecretCodeHash === inputHash;
    if (!matchesLegacy && !matchesHash) {
      return NextResponse.json({ error: 'Invalid email or secret code.' }, { status: 401 });
    }

    const { error: updateError } = await admin.auth.admin.updateUserById(user.id, { password });
    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      message: 'Password updated. You can login with the new password.',
    });
  } catch {
    return NextResponse.json({ error: 'Invalid request payload.' }, { status: 400 });
  }
}
