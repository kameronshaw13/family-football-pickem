create or replace function public.bowl_ml_base_points(signed_spread numeric)
returns numeric language plpgsql immutable strict set search_path to '' as $$
declare
 ticks numeric := least(40,abs(signed_spread)*2);
 xs integer[] := array[0,3,5,9,15,19,25,29,35,39,40];
 ys integer[] := array[100,115,125,147,180,218,275,355,475,575,600];
 i integer;
begin
 if signed_spread = 0 then return 1; end if;
 if signed_spread < 0 then
  return round(case when ticks<=5 then 100-3*ticks else 85-(ticks-5) end)/100;
 end if;
 for i in 2..array_length(xs,1) loop
  if ticks <= xs[i] then
   return round(ys[i-1]+(ys[i]-ys[i-1])*(ticks-xs[i-1])/(xs[i]-xs[i-1]))/100;
  end if;
 end loop;
 return 6;
end;
$$;

CREATE OR REPLACE FUNCTION public.bowl_pick_current_quote()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  board public.bowl_challenge_games%rowtype;
  signed_spread numeric;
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
    base_points := case when new.market <> 'moneyline' then 1 else public.bowl_ml_base_points(signed_spread) end;
  end if;
  new.potential_points := base_points * case when board.phase = 'cfp' then 2 else 1 end;
  return new;
end $function$
;

update public.bowl_challenge_picks p
set selected_line=p.selected_line, updated_at=clock_timestamp()
from public.bowl_challenge_games b, public.games g
where b.game_id=p.game_id and g.id=p.game_id and g.commence_time>clock_timestamp()
 and p.market='moneyline' and p.locked_at is null and p.graded_at is null
 and p.result='pending' and b.away_spread is not null;
