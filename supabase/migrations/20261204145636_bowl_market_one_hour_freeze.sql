create or replace function public.bowl_market_freeze_guard() returns trigger
language plpgsql set search_path = public as $$
declare cutoff_at timestamptz;
begin
  select g.commence_time - interval '1 hour' into cutoff_at from public.games as g where g.id = new.game_id;
  if new.away_spread is distinct from old.away_spread or new.total is distinct from old.total then
    if old.frozen_at is not null or cutoff_at is null or clock_timestamp() >= cutoff_at then
      raise exception 'Competition odds are frozen one hour before kickoff';
    end if;
  end if;
  return new;
end $$;
