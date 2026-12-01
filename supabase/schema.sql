-- Supply Line database: run this whole file once in Supabase > SQL Editor > New query > Run.
-- It is safe to run again; it only creates what is missing and replaces functions, triggers, policies and the view.

-- ---------- profiles: one row per signed-in player, created automatically on first sign-in ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null default 'Player' check (char_length(display_name) between 1 and 24),
  avatar_url text,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "profiles are readable by everyone" on public.profiles;
create policy "profiles are readable by everyone" on public.profiles for select using (true);
drop policy if exists "players update their own profile" on public.profiles;
create policy "players update their own profile" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
revoke update on public.profiles from anon, authenticated;
grant update (display_name) on public.profiles to authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare nm text := left(coalesce(nullif(new.raw_user_meta_data->'custom_claims'->>'global_name', ''),
                                 nullif(new.raw_user_meta_data->>'full_name', ''),
                                 nullif(new.raw_user_meta_data->>'name', ''),
                                 nullif(new.raw_user_meta_data->>'user_name', ''), 'Player'), 24);
begin
  insert into public.profiles (id, display_name, avatar_url) values (new.id, nm, new.raw_user_meta_data->>'avatar_url')
  on conflict (id) do nothing;
  return new;
exception when others then
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing; -- never block a sign-in over a profile detail
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();
-- players who signed in before this file was run still get a profile
insert into public.profiles (id, display_name, avatar_url)
select u.id, left(coalesce(nullif(u.raw_user_meta_data->'custom_claims'->>'global_name', ''), nullif(u.raw_user_meta_data->>'full_name', ''), nullif(u.raw_user_meta_data->>'name', ''), nullif(u.raw_user_meta_data->>'user_name', ''), 'Player'), 24), u.raw_user_meta_data->>'avatar_url'
from auth.users u on conflict (id) do nothing;

-- ---------- runs: every uploaded run with its replay; the checker fills in status, wave and reason ----------
create table if not exists public.runs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  sim_version text not null,
  map_code text not null,
  fac text not null,
  draft boolean not null,
  dir boolean not null,
  daily date,
  claimed_wave int not null,
  kills int,
  bosses int,
  finished boolean not null default true,
  replay jsonb not null,
  public boolean not null default false,
  status text not null default 'pending' check (status in ('pending','verified','rejected')),
  wave int,
  reason text,
  checked_at timestamptz,
  constraint replay_size check (octet_length(replay::text) < 600000)
);
create index if not exists runs_pending on public.runs (created_at) where status = 'pending';
create index if not exists runs_board on public.runs (sim_version, map_code, draft, dir, wave desc) where status = 'verified';
create index if not exists runs_daily on public.runs (sim_version, daily, draft, dir, wave desc) where status = 'verified' and daily is not null;
create index if not exists runs_user on public.runs (user_id, created_at desc);
alter table public.runs enable row level security;
drop policy if exists "read own or public runs" on public.runs;
create policy "read own or public runs" on public.runs for select using (public or auth.uid() = user_id);
drop policy if exists "players add their own runs" on public.runs;
create policy "players add their own runs" on public.runs for insert with check (auth.uid() = user_id);
drop policy if exists "players change their own runs" on public.runs;
create policy "players change their own runs" on public.runs for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "players delete their own runs" on public.runs;
create policy "players delete their own runs" on public.runs for delete using (auth.uid() = user_id);
-- players may only flip the public flag; status, wave and reason are written by the checker (service role)
revoke update on public.runs from anon, authenticated;
grant update (public) on public.runs to authenticated;

create or replace function public.runs_before_insert() returns trigger language plpgsql as $$
begin
  new.status := 'pending'; new.wave := null; new.reason := null; new.checked_at := null; new.created_at := now();
  return new;
end; $$;
drop trigger if exists runs_before_insert on public.runs;
create trigger runs_before_insert before insert on public.runs for each row execute procedure public.runs_before_insert();

-- a light brake on spam: at most 60 uploads per player per hour
create or replace function public.runs_rate_limit() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.runs where user_id = new.user_id and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Too many runs uploaded in the last hour';
  end if;
  return new;
end; $$;
drop trigger if exists runs_rate_limit on public.runs;
create trigger runs_rate_limit before insert on public.runs for each row execute procedure public.runs_rate_limit();

-- ---------- saved maps ----------
create table if not exists public.saved_maps (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  code text not null check (code ~ '^[0-9]+x[0-9]+-[emh]-[0-9]+$'),
  name text not null default '' check (char_length(name) <= 40),
  created_at timestamptz not null default now(),
  unique (user_id, code)
);
alter table public.saved_maps enable row level security;
drop policy if exists "players manage their own saved maps" on public.saved_maps;
create policy "players manage their own saved maps" on public.saved_maps for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------- leaderboard view: checked runs only, with the player's name, never the replay itself ----------
-- It reads as its owner on purpose, so checked runs show on the leaderboards even when their replay is private.
drop view if exists public.board;
create view public.board as
  select r.id, r.user_id, p.display_name, r.sim_version, r.map_code, r.fac, r.draft, r.dir, r.daily,
         r.wave, r.kills, r.bosses, r.public, r.created_at
  from public.runs r join public.profiles p on p.id = r.user_id
  where r.status = 'verified';
grant select on public.board to anon, authenticated;

-- ---------- table access (row-level security above still decides which rows) ----------
-- Supabase no longer gives its API roles access to new tables automatically (new projects since May 2026, all projects
-- since October 2026), so every role the game uses is granted here explicitly.
grant usage on schema public to anon, authenticated, service_role;
-- the run checker (GitHub Actions, secret key = service_role) reads pending runs and marks them checked
grant select, update on public.runs to service_role;
-- the website
grant select on public.profiles to anon, authenticated;
grant select on public.runs to anon, authenticated;
grant insert, delete on public.runs to authenticated;
grant select, insert, update, delete on public.saved_maps to authenticated;
