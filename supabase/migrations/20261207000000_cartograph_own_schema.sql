-- Cartograph moves out of `public` into its own schemas (2026-12-07).
--
-- The Supabase project is now shared with other Loatech apps (KeepMyRide, FeedPilot), one schema each:
--   cartograph          tables, types and the functions the API and RLS use
--   cartograph_private  trigger functions and this repo's migration history (never exposed)
--
-- ALTER ... SET SCHEMA keeps every object's OID, so data, indexes, RLS policies (including the storage
-- policies on `captures`), triggers, grants and the realtime publication keep pointing at the same
-- objects. Only function bodies that name `public.` are rewritten.
--
-- Shared auth: auth.users serves every app. Cartograph's new-user setup now runs only for users who
-- sign up from Cartograph (raw_user_meta_data.app = 'cartograph'), and each user's apps are listed in
-- raw_app_meta_data.apps (written by the apps' server code with the service role, never by users).

create schema if not exists cartograph;
create schema if not exists cartograph_private;

-- ───────────────────────────── move ─────────────────────────────
alter type public.member_role set schema cartograph;
alter type public.connection_kind set schema cartograph;
alter type public.screen_status set schema cartograph;
alter type public.map_source set schema cartograph;

alter table public.profiles set schema cartograph;
alter table public.projects set schema cartograph;
alter table public.project_members set schema cartograph;
alter table public.project_invites set schema cartograph;
alter table public.maps set schema cartograph;
alter table public.screens set schema cartograph;
alter table public.connections set schema cartograph;
alter table public.comments set schema cartograph;
alter table public.map_versions set schema cartograph;
alter table public.share_links set schema cartograph;
alter table public.api_tokens set schema cartograph;
alter table public.sync_runs set schema cartograph;

-- Called by RLS policies or the API.
alter function public.role_rank(cartograph.member_role) set schema cartograph;
alter function public.has_role(uuid, cartograph.member_role) set schema cartograph;
alter function public.is_member(uuid) set schema cartograph;
alter function public.can_write(uuid) set schema cartograph;
alter function public.accept_my_invites() set schema cartograph;
alter function public.storage_project(text) set schema cartograph;

-- Trigger functions.
alter function public.touch_updated_at() set schema cartograph_private;
alter function public.on_project_created() set schema cartograph_private;
alter function public.keep_one_owner() set schema cartograph_private;
alter function public.fill_project_from_map() set schema cartograph_private;
alter function public.check_connection_map() set schema cartograph_private;
alter function public.on_auth_user_created() set schema cartograph_private;

-- ───────────────────────────── rewrite bodies that named public. ─────────────────────────────
create or replace function cartograph.has_role(p_project uuid, p_min cartograph.member_role)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from cartograph.project_members m
    where m.project_id = p_project and m.user_id = auth.uid()
      and cartograph.role_rank(m.role) >= cartograph.role_rank(p_min)
  )
$$;

create or replace function cartograph.is_member(p_project uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select cartograph.has_role(p_project, 'viewer')
$$;

create or replace function cartograph.can_write(p_project uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select cartograph.has_role(p_project, 'editor')
     and exists (select 1 from cartograph.projects p where p.id = p_project and p.archived_at is null)
$$;

create or replace function cartograph.accept_my_invites() returns int
language plpgsql security definer set search_path = '' as $$
declare my_email text; n int;
begin
  select email into my_email from auth.users where id = auth.uid();
  if my_email is null then return 0; end if;
  insert into cartograph.project_members (project_id, user_id, role)
  select i.project_id, auth.uid(), i.role from cartograph.project_invites i
  where lower(i.email) = lower(my_email) and i.accepted_at is null and i.expires_at > now()
  on conflict do nothing;
  update cartograph.project_invites set accepted_at = now()
  where lower(email) = lower(my_email) and accepted_at is null and expires_at > now();
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function cartograph_private.on_project_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.created_by is not null then
    insert into cartograph.project_members (project_id, user_id, role) values (new.id, new.created_by, 'owner')
    on conflict do nothing;
  end if;
  return new;
end $$;

create or replace function cartograph_private.keep_one_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
declare remaining int;
begin
  if (tg_op = 'DELETE' and old.role = 'owner') or (tg_op = 'UPDATE' and old.role = 'owner' and new.role <> 'owner') then
    -- Cascading project deletes remove every member; allow that.
    if not exists (select 1 from cartograph.projects where id = old.project_id) then
      return coalesce(new, old);
    end if;
    select count(*) into remaining from cartograph.project_members
      where project_id = old.project_id and role = 'owner' and user_id <> old.user_id;
    if remaining = 0 then
      raise exception 'LAST_OWNER' using errcode = 'P0001', hint = 'Transfer ownership first.';
    end if;
  end if;
  return coalesce(new, old);
end $$;

create or replace function cartograph_private.fill_project_from_map() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select project_id into new.project_id from cartograph.maps where id = new.map_id;
  return new;
end $$;

create or replace function cartograph_private.check_connection_map() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select map_id from cartograph.screens where id = new.source_id) <> new.map_id
     or (select map_id from cartograph.screens where id = new.target_id) <> new.map_id then
    raise exception 'CONNECTION_OTHER_MAP' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- New-user setup, now only for users who sign up from Cartograph (see the trigger below).
create or replace function cartograph_private.on_auth_user_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into cartograph.profiles (id, email, display_name)
  values (new.id, new.email, nullif(split_part(new.email, '@', 1), ''))
  on conflict (id) do nothing;

  insert into cartograph.project_members (project_id, user_id, role)
  select i.project_id, new.id, i.role from cartograph.project_invites i
  where lower(i.email) = lower(new.email) and i.accepted_at is null and i.expires_at > now()
  on conflict do nothing;

  update cartograph.project_invites set accepted_at = now()
  where lower(email) = lower(new.email) and accepted_at is null and expires_at > now();
  return new;
end $$;

-- touch_updated_at and storage_project name no tables; role_rank names only its own type. Pin search_path.
alter function cartograph_private.touch_updated_at() set search_path = '';
alter function cartograph.storage_project(text) set search_path = '';
alter function cartograph.role_rank(cartograph.member_role) set search_path = '';

-- ───────────────────────────── shared auth ─────────────────────────────
drop trigger if exists on_auth_user_created on auth.users;
create trigger cartograph_on_auth_user_created after insert on auth.users
  for each row when (new.raw_user_meta_data ->> 'app' = 'cartograph')
  execute function cartograph_private.on_auth_user_created();

-- Signing in to Cartograph with an account made in another app: create the Cartograph profile.
create or replace function cartograph.ensure_member() returns void
language plpgsql security definer set search_path = '' as $$
declare v_email text;
begin
  select email into v_email from auth.users where id = auth.uid();
  if v_email is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  insert into cartograph.profiles (id, email, display_name)
  values (auth.uid(), v_email, nullif(split_part(v_email, '@', 1), ''))
  on conflict (id) do nothing;
end $$;

-- Every account in this project so far was made by Cartograph.
update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
     || jsonb_build_object('apps', jsonb_build_array('cartograph'))
 where not (coalesce(raw_app_meta_data -> 'apps', '[]'::jsonb) ? 'cartograph');

-- ───────────────────────────── grants ─────────────────────────────
-- Moved tables keep their grants; the schemas and future objects need them spelled out.
grant usage on schema cartograph to anon, authenticated, service_role;
alter default privileges in schema cartograph grant all on tables to anon, authenticated, service_role;
alter default privileges in schema cartograph grant all on sequences to anon, authenticated, service_role;
revoke all on schema cartograph_private from public, anon, authenticated;
grant usage on schema cartograph_private to service_role;

revoke execute on function cartograph.ensure_member() from public, anon;
grant execute on function cartograph.ensure_member() to authenticated, service_role;
