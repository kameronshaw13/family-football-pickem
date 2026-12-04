CREATE OR REPLACE FUNCTION public.bowl_pick_current_quote()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  board public.bowl_challenge_games%rowtype;
  signed_spread numeric;
  tier integer;
  base_points numeric;
begin
  select * into board from public.bowl_challenge_games where game_id = new.game_id;
  if not found then raise exception 'Bowl Challenge market unavailable'; end if;
  if new.market = 'total' then
    if board.total is null then raise exception 'Total is not available'; end if;
    new.selected_line := board.total;
    new.spread_at_pick := 0;
    base_points := 1;
  else
    if board.away_spread is null then raise exception 'Spread is not available'; end if;
    signed_spread := case when new.side = 'away' then board.away_spread else -board.away_spread end;
    new.spread_at_pick := signed_spread;
    new.selected_line := case when new.market = 'spread' then signed_spread else 0 end;
    tier := case when abs(signed_spread)<5 then 1 when abs(signed_spread)<10 then 2
      when abs(signed_spread)<15 then 3 when abs(signed_spread)<20 then 4 else 5 end;
    base_points := case when new.market <> 'moneyline' or signed_spread = 0 then 1
      when signed_spread > 0 then (array[1.4,2,3,5.25,6]::numeric[])[tier]
      else (array[0.85,0.7,0.6,0.55,0.5]::numeric[])[tier] end;
  end if;
  new.potential_points := base_points * case when board.phase = 'cfp' then 2 else 1 end;
  return new;
end $function$
;

create trigger bowl_pick_quote_trigger
before insert or update of market, side, selected_line, spread_at_pick, potential_points, locked_at
on public.bowl_challenge_picks for each row execute function public.bowl_pick_current_quote();

CREATE OR REPLACE FUNCTION public.bowl_reprice_editable_picks()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  update public.bowl_challenge_picks p
  set selected_line = p.selected_line, updated_at = clock_timestamp()
  where p.game_id = new.game_id and p.locked_at is null and p.graded_at is null
    and p.result = 'pending'
    and exists (select 1 from public.games g where g.id = p.game_id and g.commence_time > clock_timestamp())
    and ((p.market = 'total' and new.total is not null and new.total is distinct from old.total)
      or (p.market in ('spread','moneyline') and new.away_spread is not null and new.away_spread is distinct from old.away_spread));
  return new;
end $function$
;

create trigger bowl_reprice_editable_picks_trigger
after update of away_spread,total on public.bowl_challenge_games
for each row execute function public.bowl_reprice_editable_picks();

update public.bowl_challenge_picks p
set selected_line = p.selected_line, updated_at = clock_timestamp()
from public.bowl_challenge_games b, public.games g
where b.game_id = p.game_id and g.id = p.game_id and g.commence_time > clock_timestamp()
  and p.locked_at is null and p.graded_at is null and p.result = 'pending'
  and ((p.market = 'total' and b.total is not null)
    or (p.market in ('spread','moneyline') and b.away_spread is not null));
