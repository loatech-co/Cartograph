-- Cartograph v0.1 schema. See docs/REQUIREMENTS.md sections 2, 4 and 8.

create extension if not exists pgcrypto with schema extensions;

create type public.member_role as enum ('owner', 'editor', 'viewer');
create type public.connection_kind as enum ('navigate', 'back', 'modal', 'redirect');
create type public.screen_status as enum ('pending', 'ok', 'warning', 'failed', 'manual', 'stale');
create type public.map_source as enum ('manual', 'repo', 'crawl', 'file');

-- ───────────────────────────── profiles ─────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text check (char_length(display_name) <= 80),
  created_at timestamptz not null default now()
);

-- ───────────────────────────── projects ─────────────────────────────
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  slug text not null,
  description text check (char_length(description) <= 500),
  base_url text check (base_url is null or base_url ~* '^https?://'),
  created_by uuid references auth.users (id) on delete set null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.project_members (
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null default 'viewer',
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index on public.project_members (user_id);

create table public.project_invites (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role public.member_role not null default 'editor' check (role <> 'owner'),
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz
);
create unique index project_invites_open_email on public.project_invites (project_id, lower(email)) where accepted_at is null;

-- ───────────────────────────── maps ─────────────────────────────
create table public.maps (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null default 'Untitled map' check (char_length(btrim(name)) between 1 and 80),
  description text check (char_length(description) <= 500),
  source public.map_source not null default 'manual',
  settings jsonb not null default '{}'::jsonb,
  sync_lock_until timestamptz,
  sync_lock_by uuid,
  last_synced_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.maps (project_id);

create table public.screens (
  id uuid primary key default gen_random_uuid(),
  map_id uuid not null references public.maps (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 200),
  title text not null check (char_length(title) between 1 and 160),
  route text check (char_length(route) <= 500),
  url text check (char_length(url) <= 2000),
  state text check (char_length(state) <= 200),
  section text check (char_length(section) <= 60),
  does text check (char_length(does) <= 4000),
  notes text check (char_length(notes) <= 8000),
  source_ref text check (char_length(source_ref) <= 500),
  status public.screen_status not null default 'pending',
  error_code text,
  error_message text,
  x double precision,
  y double precision,
  capture jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (map_id, key)
);
create index on public.screens (map_id);

create table public.connections (
  id uuid primary key default gen_random_uuid(),
  map_id uuid not null references public.maps (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  source_id uuid not null references public.screens (id) on delete cascade,
  target_id uuid not null references public.screens (id) on delete cascade,
  label text check (char_length(label) <= 120),
  kind public.connection_kind not null default 'navigate',
  created_at timestamptz not null default now(),
  -- EC5.3: a loop is only allowed as a redirect or back arrow.
  check (source_id <> target_id or kind in ('redirect', 'back'))
);
create index on public.connections (map_id);
-- EC5.4: no duplicate arrow with the same label.
create unique index connections_unique on public.connections (source_id, target_id, coalesce(label, ''));

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  screen_id uuid not null references public.screens (id) on delete cascade,
  map_id uuid not null references public.maps (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.comments (screen_id);

create table public.map_versions (
  id uuid primary key default gen_random_uuid(),
  map_id uuid not null references public.maps (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  label text check (char_length(label) <= 120),
  source text not null default 'manual',
  auto boolean not null default false,
  screen_count int not null default 0,
  connection_count int not null default 0,
  snapshot jsonb not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.map_versions (map_id, created_at desc);

create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  map_id uuid not null references public.maps (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  token text not null unique,
  created_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  prefix text not null,
  token_hash text not null unique,
  last_used_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.api_tokens (user_id);

create table public.sync_runs (
  id uuid primary key default gen_random_uuid(),
  map_id uuid not null references public.maps (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  source public.map_source not null,
  status text not null default 'running' check (status in ('running', 'succeeded', 'partial', 'failed')),
  stats jsonb not null default '{}'::jsonb,
  errors jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users (id) on delete set null,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index on public.sync_runs (map_id, started_at desc);

-- ───────────────────────────── helpers ─────────────────────────────
create or replace function public.role_rank(r public.member_role) returns int
language sql immutable as $$
  select case r when 'owner' then 3 when 'editor' then 2 else 1 end
$$;

create or replace function public.has_role(p_project uuid, p_min public.member_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.project_members m
    where m.project_id = p_project and m.user_id = auth.uid()
      and public.role_rank(m.role) >= public.role_rank(p_min)
  )
$$;

create or replace function public.is_member(p_project uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(p_project, 'viewer')
$$;

-- Editors can write only while the project is not archived (EC3.8).
create or replace function public.can_write(p_project uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(p_project, 'editor')
     and exists (select 1 from public.projects p where p.id = p_project and p.archived_at is null)
$$;

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger projects_touch before update on public.projects for each row execute function public.touch_updated_at();
create trigger maps_touch before update on public.maps for each row execute function public.touch_updated_at();
create trigger screens_touch before update on public.screens for each row execute function public.touch_updated_at();

-- New project: its creator becomes the owner.
create or replace function public.on_project_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.created_by is not null then
    insert into public.project_members (project_id, user_id, role) values (new.id, new.created_by, 'owner')
    on conflict do nothing;
  end if;
  return new;
end $$;
create trigger project_owner after insert on public.projects for each row execute function public.on_project_created();

-- EC3.5: a project always keeps at least one owner.
create or replace function public.keep_one_owner() returns trigger
language plpgsql security definer set search_path = public as $$
declare remaining int;
begin
  if (tg_op = 'DELETE' and old.role = 'owner') or (tg_op = 'UPDATE' and old.role = 'owner' and new.role <> 'owner') then
    -- Cascading project deletes remove every member; allow that.
    if not exists (select 1 from public.projects where id = old.project_id) then
      return coalesce(new, old);
    end if;
    select count(*) into remaining from public.project_members
      where project_id = old.project_id and role = 'owner' and user_id <> old.user_id;
    if remaining = 0 then
      raise exception 'LAST_OWNER' using errcode = 'P0001', hint = 'Transfer ownership first.';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger members_keep_owner before update or delete on public.project_members
  for each row execute function public.keep_one_owner();

-- Denormalize project_id on map children so RLS stays a single lookup.
create or replace function public.fill_project_from_map() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select project_id into new.project_id from public.maps where id = new.map_id;
  return new;
end $$;
create trigger screens_project before insert on public.screens for each row execute function public.fill_project_from_map();
create trigger connections_project before insert on public.connections for each row execute function public.fill_project_from_map();
create trigger comments_project before insert on public.comments for each row execute function public.fill_project_from_map();
create trigger versions_project before insert on public.map_versions for each row execute function public.fill_project_from_map();
create trigger shares_project before insert on public.share_links for each row execute function public.fill_project_from_map();
create trigger runs_project before insert on public.sync_runs for each row execute function public.fill_project_from_map();

-- Arrows only join screens of the same map.
create or replace function public.check_connection_map() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select map_id from public.screens where id = new.source_id) <> new.map_id
     or (select map_id from public.screens where id = new.target_id) <> new.map_id then
    raise exception 'CONNECTION_OTHER_MAP' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger connections_same_map before insert or update on public.connections
  for each row execute function public.check_connection_map();

-- New user: profile row, and pending invites for that email are accepted (EC3.4).
create or replace function public.on_auth_user_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, nullif(split_part(new.email, '@', 1), ''))
  on conflict (id) do nothing;

  insert into public.project_members (project_id, user_id, role)
  select i.project_id, new.id, i.role from public.project_invites i
  where lower(i.email) = lower(new.email) and i.accepted_at is null and i.expires_at > now()
  on conflict do nothing;

  update public.project_invites set accepted_at = now()
  where lower(email) = lower(new.email) and accepted_at is null and expires_at > now();
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.on_auth_user_created();

-- Signed-in user claims invites sent before they had an account or after (called on sign-in).
create or replace function public.accept_my_invites() returns int
language plpgsql security definer set search_path = public as $$
declare my_email text; n int;
begin
  select email into my_email from auth.users where id = auth.uid();
  if my_email is null then return 0; end if;
  insert into public.project_members (project_id, user_id, role)
  select i.project_id, auth.uid(), i.role from public.project_invites i
  where lower(i.email) = lower(my_email) and i.accepted_at is null and i.expires_at > now()
  on conflict do nothing;
  update public.project_invites set accepted_at = now()
  where lower(email) = lower(my_email) and accepted_at is null and expires_at > now();
  get diagnostics n = row_count;
  return n;
end $$;

-- ───────────────────────────── RLS ─────────────────────────────
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.project_invites enable row level security;
alter table public.maps enable row level security;
alter table public.screens enable row level security;
alter table public.connections enable row level security;
alter table public.comments enable row level security;
alter table public.map_versions enable row level security;
alter table public.share_links enable row level security;
alter table public.api_tokens enable row level security;
alter table public.sync_runs enable row level security;

-- profiles: yourself and people you share a project with.
create policy profiles_read on public.profiles for select to authenticated using (
  id = auth.uid() or exists (
    select 1 from public.project_members a join public.project_members b on a.project_id = b.project_id
    where a.user_id = auth.uid() and b.user_id = profiles.id
  )
);
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- projects
create policy projects_read on public.projects for select to authenticated using (public.is_member(id));
create policy projects_insert on public.projects for insert to authenticated with check (created_by = auth.uid());
create policy projects_update on public.projects for update to authenticated using (public.has_role(id, 'owner'));
create policy projects_delete on public.projects for delete to authenticated using (public.has_role(id, 'owner'));

-- members: members read; owners manage; anyone may leave (trigger keeps an owner).
create policy members_read on public.project_members for select to authenticated using (public.is_member(project_id));
create policy members_insert on public.project_members for insert to authenticated with check (public.has_role(project_id, 'owner'));
create policy members_update on public.project_members for update to authenticated using (public.has_role(project_id, 'owner'));
create policy members_delete on public.project_members for delete to authenticated using (public.has_role(project_id, 'owner') or user_id = auth.uid());

-- invites: owners only.
create policy invites_all on public.project_invites for all to authenticated
  using (public.has_role(project_id, 'owner')) with check (public.has_role(project_id, 'owner'));

-- maps and their content: members read, editors write on active projects.
create policy maps_read on public.maps for select to authenticated using (public.is_member(project_id));
create policy maps_write on public.maps for insert to authenticated with check (public.can_write(project_id));
create policy maps_update on public.maps for update to authenticated using (public.can_write(project_id));
create policy maps_delete on public.maps for delete to authenticated using (public.can_write(project_id));

create policy screens_read on public.screens for select to authenticated using (public.is_member(project_id));
create policy screens_insert on public.screens for insert to authenticated
  with check (public.can_write((select m.project_id from public.maps m where m.id = map_id)));
create policy screens_update on public.screens for update to authenticated using (public.can_write(project_id));
create policy screens_delete on public.screens for delete to authenticated using (public.can_write(project_id));

create policy connections_read on public.connections for select to authenticated using (public.is_member(project_id));
create policy connections_insert on public.connections for insert to authenticated
  with check (public.can_write((select m.project_id from public.maps m where m.id = map_id)));
create policy connections_update on public.connections for update to authenticated using (public.can_write(project_id));
create policy connections_delete on public.connections for delete to authenticated using (public.can_write(project_id));

-- comments: every member (viewers too) may comment; authors and owners edit/delete.
create policy comments_read on public.comments for select to authenticated using (public.is_member(project_id));
create policy comments_insert on public.comments for insert to authenticated
  with check (author_id = auth.uid() and public.is_member((select m.project_id from public.maps m where m.id = map_id)));
create policy comments_update on public.comments for update to authenticated
  using (author_id = auth.uid() or public.has_role(project_id, 'owner') or public.has_role(project_id, 'editor'));
create policy comments_delete on public.comments for delete to authenticated
  using (author_id = auth.uid() or public.has_role(project_id, 'owner'));

create policy versions_read on public.map_versions for select to authenticated using (public.is_member(project_id));
create policy versions_insert on public.map_versions for insert to authenticated
  with check (public.can_write((select m.project_id from public.maps m where m.id = map_id)));
create policy versions_delete on public.map_versions for delete to authenticated using (public.can_write(project_id));

create policy shares_read on public.share_links for select to authenticated using (public.has_role(project_id, 'editor'));
create policy shares_insert on public.share_links for insert to authenticated
  with check (public.can_write((select m.project_id from public.maps m where m.id = map_id)));
create policy shares_update on public.share_links for update to authenticated using (public.has_role(project_id, 'editor'));

create policy tokens_own on public.api_tokens for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy runs_read on public.sync_runs for select to authenticated using (public.is_member(project_id));

-- ───────────────────────────── storage ─────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('captures', 'captures', false, 20971520, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- Object path: {project_id}/{map_id}/{screen_id}/{file}
create or replace function public.storage_project(p_name text) returns uuid
language plpgsql immutable as $$
begin
  return (string_to_array(p_name, '/'))[1]::uuid;
exception when others then return null;
end $$;

create policy captures_read on storage.objects for select to authenticated
  using (bucket_id = 'captures' and public.is_member(public.storage_project(name)));
create policy captures_write on storage.objects for insert to authenticated
  with check (bucket_id = 'captures' and public.can_write(public.storage_project(name)));
create policy captures_delete on storage.objects for delete to authenticated
  using (bucket_id = 'captures' and public.can_write(public.storage_project(name)));

-- ───────────────────────────── realtime (EC4.3) ─────────────────────────────
alter publication supabase_realtime add table public.screens, public.connections, public.comments;
alter table public.screens replica identity full;
alter table public.connections replica identity full;
