-- Repair Bowl Challenge pick validation and keep each competition line immutable once set.
create or replace function public.bowl_pick_kickoff_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  kickoff_at timestamptz;
  league_slug text;
begin
  select g.commence_time into kickoff_at
  from public.games as g where g.id = new.game_id;
  select pg.slug into league_slug
  from public.pickem_groups as pg where pg.id = new.group_id;
  if league_slug is distinct from 'bowl-challenge' then
    raise exception 'Wrong league';
  end if;
  if kickoff_at is null or clock_timestamp() >= kickoff_at then
    raise exception 'Game has kicked off';
  end if;
  if not exists (
    select 1 from public.group_members as gm
    where gm.group_id = new.group_id and gm.profile_id = new.profile_id and gm.status = 'active'
  ) then
    raise exception 'Not a league member';
  end if;
  if tg_op = 'UPDATE' then
    if old.profile_id <> new.profile_id or old.group_id <> new.group_id or old.game_id <> new.game_id then
      raise exception 'Cannot change pick ownership';
    end if;
    if old.graded_at is not null then
      raise exception 'Cannot edit graded pick';
    end if;
  end if;
  return new;
end $$;

create or replace function public.bowl_market_freeze_guard() returns trigger
language plpgsql set search_path = public as $$
declare kickoff_at timestamptz;
begin
  select g.commence_time into kickoff_at from public.games as g where g.id = new.game_id;
  if old.away_spread is not null and new.away_spread is distinct from old.away_spread then
    raise exception 'Competition spread is frozen';
  end if;
  if old.total is not null and new.total is distinct from old.total then
    raise exception 'Competition total is frozen';
  end if;
  if kickoff_at is null or
     (clock_timestamp() >= kickoff_at and
      (new.away_spread is distinct from old.away_spread or new.total is distinct from old.total)) then
    raise exception 'Competition odds cannot change after kickoff';
  end if;
  return new;
end $$;
drop trigger if exists bowl_market_freeze_guard_trigger on public.bowl_challenge_games;
create trigger bowl_market_freeze_guard_trigger
before update of away_spread,total on public.bowl_challenge_games
for each row execute function public.bowl_market_freeze_guard();
