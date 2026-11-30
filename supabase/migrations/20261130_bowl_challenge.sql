-- Bowl Challenge is isolated from regular-season picks, money and side bets.
create table if not exists public.bowl_challenge_games (
  game_id text primary key references public.games(id) on delete restrict,
  phase text not null check (phase in ('conference','bowl','cfp')),
  label text,
  away_spread numeric,
  total numeric,
  quote_source text,
  quoted_at timestamptz,
  frozen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bowl_lines_valid check (
    (away_spread is null or (away_spread between -99.5 and 99.5)) and
    (total is null or (total between 0.5 and 199.5))
  )
);

create table if not exists public.bowl_challenge_picks (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.pickem_groups(id) on delete restrict,
  profile_id uuid not null references public.profiles(id) on delete restrict,
  game_id text not null references public.bowl_challenge_games(game_id) on delete restrict,
  market text not null check (market in ('spread','moneyline','total')),
  side text not null check (side in ('home','away','over','under')),
  selected_line numeric not null,
  spread_at_pick numeric not null,
  potential_points numeric not null check (potential_points >= 0 and potential_points <= 12),
  result text not null default 'pending' check (result in ('pending','win','loss','push','canceled')),
  earned_points numeric not null default 0 check (earned_points >= 0 and earned_points <= 12),
  graded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (profile_id, game_id),
  constraint bowl_pick_side check (
    (market in ('spread','moneyline') and side in ('home','away')) or
    (market='total' and side in ('over','under'))
  )
);
create index if not exists bowl_picks_group_profile on public.bowl_challenge_picks(group_id,profile_id);
create index if not exists bowl_picks_group_game on public.bowl_challenge_picks(group_id,game_id);

-- All client reads/writes must go through the session-authenticated server API.
alter table public.bowl_challenge_games enable row level security;
alter table public.bowl_challenge_picks enable row level security;
revoke all on public.bowl_challenge_games from anon,authenticated;
revoke all on public.bowl_challenge_picks from anon,authenticated;

create or replace function public.bowl_pick_kickoff_guard() returns trigger
language plpgsql set search_path = public as $$
declare starts timestamptz;
declare slug text;
begin
 select commence_time into starts from public.games where id=new.game_id;
 select slug into slug from public.pickem_groups where id=new.group_id;
 if slug is distinct from 'bowl-challenge' then raise exception 'Wrong league'; end if;
 if starts is null or clock_timestamp() >= starts then raise exception 'Game has kicked off'; end if;
 if not exists(select 1 from public.group_members where group_id=new.group_id and profile_id=new.profile_id and status='active')
 then raise exception 'Not a league member'; end if;
 if tg_op='UPDATE' then
   if old.profile_id <> new.profile_id or old.group_id <> new.group_id or old.game_id <> new.game_id then
     raise exception 'Cannot change pick ownership';
   end if;
   if old.graded_at is not null then raise exception 'Cannot edit graded pick'; end if;
 end if;
 return new;
end $$;

drop trigger if exists bowl_pick_kickoff_guard_trigger on public.bowl_challenge_picks;
create trigger bowl_pick_kickoff_guard_trigger before insert or update of
 market,side,selected_line,spread_at_pick,potential_points,profile_id,game_id,group_id
 on public.bowl_challenge_picks for each row execute function public.bowl_pick_kickoff_guard();

create table if not exists public.bowl_challenge_tiebreakers (
  group_id uuid not null references public.pickem_groups(id),
  profile_id uuid not null references public.profiles(id),
  predicted_combined_score integer not null check (predicted_combined_score between 0 and 250),
  updated_at timestamptz not null default now(),
  primary key (group_id,profile_id)
);
alter table public.bowl_challenge_tiebreakers enable row level security;
revoke all on public.bowl_challenge_tiebreakers from anon,authenticated;
