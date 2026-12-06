-- Only the Auth facilities referenced by the migrations. No application
-- tables, policies, permissions, projections or save logic are mocked.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema auth;
create table auth.users (
  id uuid primary key,
  email text not null,
  email_confirmed_at timestamptz default now(),
  banned_until timestamptz,
  created_at timestamptz default now(),
  raw_user_meta_data jsonb not null default '{}'
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to authenticated;

-- Lightweight Storage catalog for applying policies. Object transfer is tested on local Supabase.
create schema storage;
create table storage.buckets (
  id text primary key, name text not null, public boolean not null, file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (id uuid primary key, bucket_id text not null references storage.buckets(id));
alter table storage.objects enable row level security;
