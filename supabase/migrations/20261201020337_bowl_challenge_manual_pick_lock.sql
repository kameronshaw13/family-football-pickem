alter table public.bowl_challenge_picks
  add column if not exists locked_at timestamptz;

create or replace function public.bowl_pick_edit_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  kickoff_at timestamptz;
begin
  if old.locked_at is not null or old.graded_at is not null then
    raise exception 'This pick is locked.';
  end if;

  select game.commence_time into kickoff_at
    from public.games as game where game.id = old.game_id;
  if kickoff_at is null or clock_timestamp() >= kickoff_at then
    raise exception 'Picks locked at kickoff.';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger bowl_pick_edit_guard_trigger
before delete or update of locked_at, market, side, selected_line, spread_at_pick, potential_points
on public.bowl_challenge_picks for each row execute function public.bowl_pick_edit_guard();
