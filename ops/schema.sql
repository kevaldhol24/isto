-- Ishto anonymous game stats (D-014). Paste into the Supabase SQL editor once.
-- The game's public (anon) key can only INSERT. Nobody can read rows with it.
-- The ops page reads through ops_export(), which needs the secret you set below.

create table if not exists public.games (
  id         uuid primary key,
  created_at timestamptz not null default now(),
  iid        text not null,          -- random install id (not linked to a person)
  app        text,                   -- app version
  plat       text,                   -- web / android
  data       jsonb not null          -- the game summary (see game/stats.js)
);
create index if not exists games_created_at on public.games (created_at);

alter table public.games enable row level security;
drop policy if exists "game adds its summary" on public.games;
create policy "game adds its summary" on public.games
  for insert to anon
  with check (octet_length(data::text) < 8000 and length(iid) <= 64);
-- No select/update/delete policy: the public key cannot read or change anything.

-- Secret for the ops page. CHANGE THIS to a long random phrase before running.
create table if not exists public.ops_secret (secret text not null);
alter table public.ops_secret enable row level security;
revoke all on public.ops_secret from anon, authenticated;
delete from public.ops_secret;
insert into public.ops_secret values ('CHANGE-ME-to-a-long-random-phrase');

create or replace function public.ops_export(secret text, skip int default 0, lim int default 1000)
returns setof public.games
language sql stable security definer set search_path = public as $$
  select g.* from public.games g
  where exists (select 1 from public.ops_secret s where s.secret = ops_export.secret)
  order by g.created_at, g.id
  offset greatest(skip, 0) limit least(greatest(lim, 1), 5000);
$$;
revoke all on function public.ops_export(text, int, int) from public;
grant execute on function public.ops_export(text, int, int) to anon;
