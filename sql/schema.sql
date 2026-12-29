create schema if not exists sonha;
create table if not exists sonha.listings (
  id uuid primary key,
  owner_id uuid not null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists listings_owner_created on sonha.listings(owner_id, created_at desc);
create table if not exists sonha.settings (
  owner_id uuid primary key,
  payload jsonb not null default '{"contact":"","groups":[]}'::jsonb
);
create table if not exists sonha.customers (
  id uuid primary key,
  owner_id uuid not null,
  payload jsonb not null
);
create table if not exists sonha.leads (
  key text primary key,
  payload jsonb not null
);
create table if not exists sonha.post_queue (
  id uuid primary key,
  owner_id uuid not null,
  status text not null default 'pending',
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists post_queue_status_created on sonha.post_queue(status, created_at asc);
