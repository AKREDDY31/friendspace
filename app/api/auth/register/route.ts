import { createHash } from 'crypto';
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeInterests(raw: string) {
  return raw
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 20);
}

function hashSecret(secret: string) {
  return createHash('sha256').update(secret).digest('hex');
}

function slugName(name: string) {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 12);
  return slug || 'user';
}

async function generatePublicId(admin: ReturnType<typeof createAdminClient>, name: string) {
  const base = slugName(name);
  for (let i = 0; i < 12; i++) {
    const suffix = Math.floor(1000 + Math.random() * 9000).toString();
    const candidate = `${base}_${suffix}`;
    const { data } = await admin
      .from('profiles')
      .select('id')
      .eq('public_id', candidate)
      .limit(1);
    if (!data || data.length === 0) return candidate;
  }
  return `${base}_${Date.now().toString().slice(-6)}`;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = String(body?.email ?? '')
      .trim()
      .toLowerCase();
    const password = String(body?.password ?? '');
    const name = String(body?.name ?? '').trim();
    const age = Number(body?.age ?? 0);
    const gender = String(body?.gender ?? '');
    const bio = String(body?.bio ?? '').trim();
    const lookingFor = String(body?.lookingFor ?? 'Friends');
    const city = String(body?.city ?? '').trim();
    const interests = String(body?.interests ?? '');
    const secretCode = String(body?.secretCode ?? '')
      .trim()
      .toLowerCase();
    const acceptedPolicies = Boolean(body?.acceptedPolicies);

    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: 'Please enter a valid email.' }, { status: 400 });
    }
    if (!password || password.length < 6) {
      return NextResponse.json({ error: 'Password must be at least 6 characters.' }, { status: 400 });
    }
    if (!name) {
      return NextResponse.json({ error: 'Name is required.' }, { status: 400 });
    }
    if (!Number.isFinite(age) || age < 18 || age > 99) {
      return NextResponse.json({ error: 'Age must be between 18 and 99.' }, { status: 400 });
    }
    if (!secretCode || secretCode.length < 4) {
      return NextResponse.json({ error: 'Secret code must be at least 4 characters.' }, { status: 400 });
    }
    if (!acceptedPolicies) {
      return NextResponse.json({ error: 'You must accept community policies.' }, { status: 400 });
    }

    const admin = createAdminClient();
    const interestsArray = normalizeInterests(interests);
    const secretCodeHash = hashSecret(secretCode);
    const publicId = await generatePublicId(admin, name);

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        public_id: publicId,
        name,
        age,
        gender,
        bio,
        looking_for: lookingFor,
        city,
        interests,
        policy_accepted: true,
        secret_code_hash: secretCodeHash,
      },
    });

    if (createError || !created.user) {
      const msg = (createError?.message || '').toLowerCase();
      if (msg.includes('already') || msg.includes('exists') || msg.includes('registered')) {
        return NextResponse.json({ error: 'This email is already registered. Please login.' }, { status: 409 });
      }
      return NextResponse.json({ error: createError?.message || 'Unable to create account.' }, { status: 500 });
    }

    const fullProfile = {
      id: created.user.id,
      public_id: publicId,
      name,
      age,
      gender,
      bio: bio || null,
      looking_for: lookingFor,
      city: city || null,
      interests: interestsArray,
      policy_accepted: true,
      last_seen: new Date().toISOString(),
    };

    let { error: profileError } = await admin.from('profiles').upsert(fullProfile, { onConflict: 'id' });

    // Backward-compatible fallback chain for older schemas.
    if (profileError) {
      const noPublicIdProfile = {
        id: created.user.id,
        name,
        age,
        gender,
        bio: bio || null,
        looking_for: lookingFor,
        city: city || null,
        interests: interestsArray,
        policy_accepted: true,
        last_seen: new Date().toISOString(),
      };
      const retry1 = await admin.from('profiles').upsert(noPublicIdProfile, { onConflict: 'id' });
      profileError = retry1.error;

      if (profileError) {
        const basicProfile = {
          id: created.user.id,
          name,
          age,
          gender,
          bio: bio || null,
          policy_accepted: true,
          last_seen: new Date().toISOString(),
        };
        const retry2 = await admin.from('profiles').upsert(basicProfile, { onConflict: 'id' });
        profileError = retry2.error;
      }
    }

    if (profileError) {
      return NextResponse.json(
        { error: `Account created, but profile sync failed: ${profileError.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, message: 'Registration successful. Please login.' });
  } catch {
    return NextResponse.json({ error: 'Invalid request payload.' }, { status: 400 });
  }
}
