# FriendSpace

A modern anonymous-friendly social chat app where users can discover active people, send connection requests, and chat through direct messages after acceptance.

## Features

- Email/password auth with Supabase
- Required profile onboarding: name, age, gender, bio, avatar
- Search active users (online based on last-seen)
- Dating-style discovery feed with filters (age, gender, intent)
- Compatibility score, pass action, and quick connect
- Connection request flow (pending/accept/reject)
- DM only after accepted request
- Text + image messaging + icebreaker prompts
- User profile view with basic details and counts
- Followers/following counts only (no public list visibility)
- Strict community policy page with behavior guidance
- Stylish responsive UI inspired by social and dating app patterns

## Tech Stack

- Next.js 14 (App Router, TypeScript)
- Supabase (Auth, Postgres, Storage, Realtime)
- Tailwind CSS

## Setup

1. Install dependencies:

```bash
npm install
```

2. Create `.env.local` from `.env.example` and fill values.
3. In Supabase SQL editor, run [`supabase/schema.sql`](supabase/schema.sql).
   If you already ran an older schema, run it again to apply new columns and function updates.
4. Start app:

```bash
npm run dev
```

## Notes

- Create storage buckets in Supabase dashboard:
  - `avatars` (public)
  - `chat-images` (public)
- If email confirmation is enabled, users must verify email before login.
- For direct in-app forgot-password reset, set `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`.
