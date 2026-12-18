-- Cleaning Plan Manager · row level security & privileges
-- Staff authenticate with Supabase JWTs that carry the `user_role` claim.

-- ---------------------------------------------------------------------------
-- Helper functions used by RLS policies
-- ---------------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'user_role', '') = 'admin';
$$;

-- True when the caller is the staff member actively assigned to the room, or
-- has scanned it before (so their own history stays readable after reassignment).
create or replace function public.is_assigned_to_room(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.cleaning_schedules s
     where s.room_id = p_room_id
       and s.assigned_to = auth.uid()
       and s.is_active = true
  )
  or exists (
    select 1
      from public.scans sc
     where sc.room_id = p_room_id
       and sc.user_id = auth.uid()
  );
$$;

-- ---------------------------------------------------------------------------
-- Enable RLS on every table
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.cleaning_schedules enable row level security;
alter table public.scans enable row level security;
alter table public.audit_log enable row level security;
alter table public.audit_chain_head enable row level security;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------

create policy profiles_select_own_or_admin
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()) or public.is_admin());

-- The access-token hook (runs as supabase_auth_admin) needs to read roles.
create policy profiles_select_auth_admin
  on public.profiles for select
  to supabase_auth_admin
  using (true);

-- ---------------------------------------------------------------------------
-- rooms · staff see rooms assigned to them or that they cleaned; admins see all
-- ---------------------------------------------------------------------------

create policy rooms_select_admin
  on public.rooms for select
  to authenticated
  using (public.is_admin());

create policy rooms_select_staff
  on public.rooms for select
  to authenticated
  using (public.is_assigned_to_room(id));

-- ---------------------------------------------------------------------------
-- cleaning_schedules · staff see their own assignments; admins see all
-- ---------------------------------------------------------------------------

create policy schedules_select_admin
  on public.cleaning_schedules for select
  to authenticated
  using (public.is_admin());

create policy schedules_select_own
  on public.cleaning_schedules for select
  to authenticated
  using (assigned_to = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- scans · staff read and insert only their own; admins read all
-- (updates such as photo_url go through the backend service role)
-- ---------------------------------------------------------------------------

create policy scans_select_admin
  on public.scans for select
  to authenticated
  using (public.is_admin());

create policy scans_select_own
  on public.scans for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy scans_insert_own
  on public.scans for insert
  to authenticated
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- audit_log · immutable; admins may read, nobody writes via the Data API.
-- Entries are only created inside confirm_scan() (security definer).
-- ---------------------------------------------------------------------------

create policy audit_log_select_admin
  on public.audit_log for select
  to authenticated
  using (public.is_admin());

-- audit_chain_head has RLS enabled and no policies: service role only.

-- ---------------------------------------------------------------------------
-- Table privileges
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;

grant select on public.profiles to authenticated;
grant select on public.rooms to authenticated;
grant select on public.cleaning_schedules to authenticated;
grant select, insert on public.scans to authenticated;
grant select on public.audit_log to authenticated;

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

grant select on public.profiles to supabase_auth_admin;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------

revoke execute on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;

revoke execute on function public.is_assigned_to_room(uuid) from public, anon;
grant execute on function public.is_assigned_to_room(uuid) to authenticated, service_role;

revoke execute on function public.confirm_scan(uuid, uuid, uuid, uuid, timestamptz, date, jsonb) from public, anon, authenticated;
grant execute on function public.confirm_scan(uuid, uuid, uuid, uuid, timestamptz, date, jsonb) to service_role;

revoke execute on function public.set_room_schedule(uuid, uuid, public.schedule_frequency, smallint[], time, time) from public, anon, authenticated;
grant execute on function public.set_room_schedule(uuid, uuid, public.schedule_frequency, smallint[], time, time) to service_role;

revoke execute on function public.update_room_schedule(uuid, uuid, public.schedule_frequency, smallint[], time, time, boolean) from public, anon, authenticated;
grant execute on function public.update_room_schedule(uuid, uuid, public.schedule_frequency, smallint[], time, time, boolean) to service_role;

revoke execute on function public.reset_demo_data() from public, anon, authenticated;
grant execute on function public.reset_demo_data() to service_role;
