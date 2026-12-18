-- Cleaning Plan Manager · core schema
-- Tables, constraints, triggers and transactional RPCs.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type public.app_role as enum ('staff', 'admin');
create type public.schedule_frequency as enum ('daily', 'weekly');

-- ---------------------------------------------------------------------------
-- profiles · extends auth.users
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  email text,
  role public.app_role not null default 'staff',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Every new auth user gets a profile. Role is always 'staff'; elevation to admin
-- is done explicitly by a service-role operation, never from user metadata.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  v_name := btrim(coalesce(new.raw_user_meta_data ->> 'name', ''));
  if v_name = '' then
    v_name := split_part(coalesce(new.email, 'user'), '@', 1);
  end if;

  insert into public.profiles (id, name, email, role)
  values (new.id, left(v_name, 80), new.email, 'staff')
  on conflict (id) do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- rooms · each room carries an opaque token encoded in its printed QR card
-- ---------------------------------------------------------------------------

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  floor integer not null check (floor between 0 and 200),
  qr_token text not null unique default (
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
  ),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger rooms_set_updated_at
  before update on public.rooms
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- cleaning_schedules · at most one active schedule per room
-- days_of_week uses Postgres EXTRACT(DOW): 0 = Sunday … 6 = Saturday
-- ---------------------------------------------------------------------------

create table public.cleaning_schedules (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  assigned_to uuid not null references public.profiles (id) on delete restrict,
  frequency public.schedule_frequency not null default 'daily',
  days_of_week smallint[] not null default '{0,1,2,3,4,5,6}',
  window_start time not null,
  window_end time not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cleaning_schedules_window_valid check (window_start < window_end),
  constraint cleaning_schedules_days_valid check (
    cardinality(days_of_week) between 1 and 7
    and days_of_week <@ array[0,1,2,3,4,5,6]::smallint[]
  )
);

create unique index cleaning_schedules_one_active_per_room
  on public.cleaning_schedules (room_id)
  where is_active;

create index cleaning_schedules_assigned_to_idx
  on public.cleaning_schedules (assigned_to)
  where is_active;

create trigger cleaning_schedules_set_updated_at
  before update on public.cleaning_schedules
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- scans · id is the client-generated scan UUID, which makes retries idempotent
-- One confirmed cleaning per room, schedule occurrence and service day.
-- ---------------------------------------------------------------------------

create table public.scans (
  id uuid primary key,
  room_id uuid not null references public.rooms (id) on delete restrict,
  schedule_id uuid not null references public.cleaning_schedules (id) on delete restrict,
  user_id uuid not null references public.profiles (id) on delete restrict,
  scanned_at timestamptz not null,
  service_date date not null,
  synced_at timestamptz not null default now(),
  checklist jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist) = 'array'),
  photo_url text,
  created_at timestamptz not null default now(),
  constraint scans_one_per_occurrence unique (room_id, schedule_id, service_date)
);

create index scans_user_scanned_idx on public.scans (user_id, scanned_at desc);
create index scans_room_scanned_idx on public.scans (room_id, scanned_at desc);
create index scans_service_date_idx on public.scans (service_date);

-- ---------------------------------------------------------------------------
-- audit_log · append-only, hash-chained proof trail
-- hash = sha256("v1|prev_hash|scan_id|actor_id|action|created_at_iso|room_id|scanned_at_iso")
-- audit_chain_head anchors the tip of the chain so truncation is detectable.
-- ---------------------------------------------------------------------------

create table public.audit_log (
  id bigint generated always as identity primary key,
  scan_id uuid not null unique references public.scans (id) on delete restrict,
  actor_id uuid not null references public.profiles (id) on delete restrict,
  action text not null,
  created_at timestamptz not null default now(),
  prev_hash text not null,
  hash text not null
);

create table public.audit_chain_head (
  id smallint primary key default 1 check (id = 1),
  last_audit_id bigint not null,
  last_hash text not null,
  updated_at timestamptz not null default now()
);

-- Rows can never be updated or deleted. The only exception is a purge performed
-- by the service-role-only reset_demo_data() RPC, used to reseed demo data.
create or replace function public.guard_audit_log()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' and current_setting('app.allow_audit_purge', true) = 'on' then
    return old;
  end if;
  raise exception 'audit_log is append-only: % is not allowed', tg_op using errcode = '42501';
end;
$$;

create trigger audit_log_guard_rows
  before update or delete on public.audit_log
  for each row execute function public.guard_audit_log();

create trigger audit_log_guard_truncate
  before truncate on public.audit_log
  for each statement execute function public.guard_audit_log();

-- ---------------------------------------------------------------------------
-- confirm_scan · atomic scan insert + audit append (service role only)
-- Returns { status: created | duplicate_id | already_cleaned, scan, ... }
-- ---------------------------------------------------------------------------

create or replace function public.confirm_scan(
  p_scan_id uuid,
  p_room_id uuid,
  p_schedule_id uuid,
  p_user_id uuid,
  p_scanned_at timestamptz,
  p_service_date date,
  p_checklist jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_existing public.scans%rowtype;
  v_occurrence public.scans%rowtype;
  v_scan public.scans%rowtype;
  v_prev_hash text;
  v_hash text;
  v_payload text;
  v_now timestamptz;
  v_scanned_at timestamptz;
  v_created_iso text;
  v_scanned_iso text;
  v_audit_id bigint;
begin
  -- Fast path: this scan_id was already stored (client retry).
  select * into v_existing from public.scans where id = p_scan_id;
  if found then
    return jsonb_build_object('status', 'duplicate_id', 'scan', to_jsonb(v_existing));
  end if;

  -- Serialize chain writers for the remainder of the transaction.
  perform pg_advisory_xact_lock(hashtext('public.audit_log.chain'));

  select * into v_occurrence
    from public.scans
   where room_id = p_room_id
     and schedule_id = p_schedule_id
     and service_date = p_service_date;
  if found then
    return jsonb_build_object('status', 'already_cleaned', 'scan', to_jsonb(v_occurrence));
  end if;

  -- Millisecond precision so hashes can be recomputed identically from JS ISO strings.
  v_now := date_trunc('milliseconds', now());
  v_scanned_at := date_trunc('milliseconds', p_scanned_at);

  insert into public.scans (id, room_id, schedule_id, user_id, scanned_at, service_date, synced_at, checklist)
  values (p_scan_id, p_room_id, p_schedule_id, p_user_id, v_scanned_at, p_service_date, v_now, coalesce(p_checklist, '[]'::jsonb))
  returning * into v_scan;

  select last_hash into v_prev_hash from public.audit_chain_head where id = 1;
  if v_prev_hash is null then
    v_prev_hash := 'GENESIS';
  end if;

  v_created_iso := to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_scanned_iso := to_char(v_scanned_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

  v_payload := concat_ws('|',
    'v1',
    v_prev_hash,
    v_scan.id::text,
    p_user_id::text,
    'scan.confirmed',
    v_created_iso,
    p_room_id::text,
    v_scanned_iso
  );
  v_hash := encode(digest(v_payload, 'sha256'), 'hex');

  insert into public.audit_log (scan_id, actor_id, action, created_at, prev_hash, hash)
  values (v_scan.id, p_user_id, 'scan.confirmed', v_now, v_prev_hash, v_hash)
  returning id into v_audit_id;

  insert into public.audit_chain_head (id, last_audit_id, last_hash, updated_at)
  values (1, v_audit_id, v_hash, v_now)
  on conflict (id) do update
    set last_audit_id = excluded.last_audit_id,
        last_hash = excluded.last_hash,
        updated_at = excluded.updated_at;

  return jsonb_build_object(
    'status', 'created',
    'scan', to_jsonb(v_scan),
    'audit_id', v_audit_id,
    'audit_hash', v_hash
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Schedule RPCs · keep "one active schedule per room" invariant inside a tx
-- ---------------------------------------------------------------------------

create or replace function public.set_room_schedule(
  p_room_id uuid,
  p_assigned_to uuid,
  p_frequency public.schedule_frequency,
  p_days_of_week smallint[],
  p_window_start time,
  p_window_end time
)
returns public.cleaning_schedules
language plpgsql
security definer
set search_path = public
as $$
declare
  v_schedule public.cleaning_schedules;
begin
  update public.cleaning_schedules
     set is_active = false
   where room_id = p_room_id
     and is_active = true;

  insert into public.cleaning_schedules
    (room_id, assigned_to, frequency, days_of_week, window_start, window_end, is_active)
  values
    (p_room_id,
     p_assigned_to,
     p_frequency,
     case when p_frequency = 'daily' then array[0,1,2,3,4,5,6]::smallint[] else p_days_of_week end,
     p_window_start,
     p_window_end,
     true)
  returning * into v_schedule;

  return v_schedule;
end;
$$;

create or replace function public.update_room_schedule(
  p_schedule_id uuid,
  p_assigned_to uuid default null,
  p_frequency public.schedule_frequency default null,
  p_days_of_week smallint[] default null,
  p_window_start time default null,
  p_window_end time default null,
  p_is_active boolean default null
)
returns public.cleaning_schedules
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current public.cleaning_schedules;
  v_frequency public.schedule_frequency;
  v_days smallint[];
begin
  select * into v_current
    from public.cleaning_schedules
   where id = p_schedule_id
   for update;
  if not found then
    raise exception 'schedule_not_found' using errcode = 'P0002';
  end if;

  v_frequency := coalesce(p_frequency, v_current.frequency);
  v_days := coalesce(p_days_of_week, v_current.days_of_week);
  if v_frequency = 'daily' then
    v_days := array[0,1,2,3,4,5,6]::smallint[];
  end if;

  if p_is_active = true then
    update public.cleaning_schedules
       set is_active = false
     where room_id = v_current.room_id
       and id <> p_schedule_id
       and is_active = true;
  end if;

  update public.cleaning_schedules
     set assigned_to = coalesce(p_assigned_to, assigned_to),
         frequency = v_frequency,
         days_of_week = v_days,
         window_start = coalesce(p_window_start, window_start),
         window_end = coalesce(p_window_end, window_end),
         is_active = coalesce(p_is_active, is_active)
   where id = p_schedule_id
  returning * into v_current;

  return v_current;
end;
$$;

-- ---------------------------------------------------------------------------
-- reset_demo_data · service-role-only wipe used before reseeding the demo
-- ---------------------------------------------------------------------------

create or replace function public.reset_demo_data()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform set_config('app.allow_audit_purge', 'on', true);
  -- `where true` keeps the Supabase safe-update guard satisfied.
  delete from public.audit_log where true;
  delete from public.audit_chain_head where true;
  delete from public.scans where true;
  delete from public.cleaning_schedules where true;
  delete from public.rooms where true;
  perform set_config('app.allow_audit_purge', 'off', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- JWT custom access token hook · adds `user_role` to access tokens
-- ---------------------------------------------------------------------------

create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
  v_claims jsonb;
begin
  select role::text into v_role from public.profiles where id = (event ->> 'user_id')::uuid;

  v_claims := coalesce(event -> 'claims', '{}'::jsonb);
  if v_role is not null then
    v_claims := jsonb_set(v_claims, '{user_role}', to_jsonb(v_role), true);
  end if;

  return jsonb_set(event, '{claims}', v_claims, true);
end;
$$;
