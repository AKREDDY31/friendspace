-- Seed 5 demo users for testing login/chat flows
-- Run this in Supabase SQL Editor after schema.sql

create extension if not exists pgcrypto;

do $$
declare
  demo_emails text[] := array[
    'demo1@friendspace.test',
    'demo2@friendspace.test',
    'demo3@friendspace.test',
    'demo4@friendspace.test',
    'demo5@friendspace.test'
  ];
  demo_passwords text[] := array[
    'Demo@12345',
    'Demo@12345',
    'Demo@12345',
    'Demo@12345',
    'Demo@12345'
  ];
  demo_names text[] := array[
    'Aarav',
    'Diya',
    'Kabir',
    'Mira',
    'Rohan'
  ];
  demo_genders text[] := array[
    'Male',
    'Female',
    'Male',
    'Female',
    'Male'
  ];
  demo_city text[] := array[
    'Hyderabad',
    'Bengaluru',
    'Chennai',
    'Mumbai',
    'Pune'
  ];
  demo_intent text[] := array[
    'Friends',
    'Dating',
    'Friends',
    'Serious relationship',
    'Networking'
  ];
  demo_interests text[] := array[
    'music,travel,fitness',
    'movies,food,art',
    'cricket,tech,gaming',
    'books,coffee,design',
    'startups,travel,photography'
  ];
  i int;
  uid uuid;
  has_city boolean;
  has_looking_for boolean;
  has_interests boolean;
begin
  select exists (
    select 1
    from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'city'
  ) into has_city;

  select exists (
    select 1
    from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'looking_for'
  ) into has_looking_for;

  select exists (
    select 1
    from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'interests'
  ) into has_interests;

  for i in 1..array_length(demo_emails, 1) loop
    select id into uid from auth.users where email = demo_emails[i];

    if uid is null then
      uid := gen_random_uuid();

      insert into auth.users (
        instance_id,
        id,
        aud,
        role,
        email,
        encrypted_password,
        email_confirmed_at,
        created_at,
        updated_at,
        raw_app_meta_data,
        raw_user_meta_data,
        is_sso_user,
        confirmation_token,
        email_change,
        email_change_token_new,
        recovery_token
      )
      values (
        '00000000-0000-0000-0000-000000000000',
        uid,
        'authenticated',
        'authenticated',
        demo_emails[i],
        crypt(demo_passwords[i], gen_salt('bf')),
        now(),
        now(),
        now(),
        '{"provider":"email","providers":["email"]}',
        jsonb_build_object(
          'name', demo_names[i],
          'age', 22 + i,
          'gender', demo_genders[i],
          'bio', 'Friendly and open to meaningful conversations.',
          'looking_for', demo_intent[i],
          'city', demo_city[i],
          'interests', demo_interests[i],
          'policy_accepted', true
        ),
        false,
        '',
        '',
        '',
        ''
      );

      insert into auth.identities (
        id,
        user_id,
        identity_data,
        provider,
        provider_id,
        last_sign_in_at,
        created_at,
        updated_at
      )
      values (
        gen_random_uuid(),
        uid,
        jsonb_build_object('sub', uid::text, 'email', demo_emails[i]),
        'email',
        uid::text,
        now(),
        now(),
        now()
      );
    end if;

    update public.profiles
    set
      name = demo_names[i],
      age = 22 + i,
      gender = demo_genders[i],
      bio = 'Friendly and open to meaningful conversations.',
      policy_accepted = true,
      last_seen = now()
    where id = uid;

    if has_city then
      update public.profiles
      set city = demo_city[i]
      where id = uid;
    end if;

    if has_looking_for then
      update public.profiles
      set looking_for = demo_intent[i]
      where id = uid;
    end if;

    if has_interests then
      update public.profiles
      set interests = regexp_split_to_array(demo_interests[i], '\s*,\s*')
      where id = uid;
    end if;
  end loop;
end $$;
