"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import { ChevronDown, Lock, ScrollText, Star, X } from "lucide-react";
import {useRouter,useSearchParams} from "next/navigation";
import HeaderLeaguePicker from "@/components/HeaderLeaguePicker";
import SettingsPanel from "@/components/SettingsPanel";
import PrimaryBottomNav from "@/components/PrimaryBottomNav";
import {AppChrome} from "@/components/PersistentAppChrome";
import BoardDaySelector from "@/components/BoardDaySelector";
import { useFavorites } from "@/lib/favorites";
import BoardLeagueSection from "@/components/BoardLeagueSection";
import MatchupCardFrame from "@/components/MatchupCardFrame";
import PickCardRow from "@/components/PickCardRow";
import SectionTabs from "@/components/SectionTabs";
import { hasPickScoreBug, PickScoreBug } from "@/components/PickemPickViews";
import NumericText from "@/components/NumericText";
import { BoardTeamIdentity, LivePeriodText, LockedPickIndicator, MatchupLogoPair, ResponsiveTeamName, ResponsiveText, TeamLogo, abbreviatedTeamName, cardGameStateText, displayTeamName, logoForTeam, matchupSeparator, timeText } from "@/components/PickemPresentationShared";
import { matchupDateFormatter } from "@/lib/displayDates";
import { gameDayKey, isFinalGame } from "@/lib/gameBoardStatus";
import MatchupPreview from "@/components/MatchupPreview";
import GameTracker from "@/components/GameTracker";
import {bowlPotentialPoints} from "@/lib/bowlChallengeScoring";
import {getClientSessionToken} from "@/lib/clientSession";
import {ruleSections} from "@/lib/rulePresentation";
import type {Game} from "@/lib/types";
import type {LeagueTab} from "@/lib/leagueNavigation";
import type {LeagueMembership} from "@/lib/leagueAccess";

type Phase="conference"|"bowl"|"cfp";
type BowlGame=Game&{bowl:{phase:Phase;label:string|null;away_spread:number|null;total:number|null}};
type BowlPick={id:string;profile_id:string;game_id:string;market:"spread"|"moneyline"|"total";
 side:"away"|"home"|"over"|"under";selected_line:number;spread_at_pick:number;potential_points:number;
 result:string;earned_points:number;graded_at:string|null;locked_at?:string|null;updated_at?:string};
type Board={profileId:string;profile?:{id:string;username:string;display_name:string};league:string;games:BowlGame[];picks:BowlPick[];
 standings:Array<{id:string;name:string;rank:number;total:number;tiebreak:number|null;predictedTotal:number|null}>;myTiebreak:number|null};
type Tab="picks"|"card"|"standings"|"settings";
type Choice = Pick<BowlPick, "market" | "side" | "selected_line" | "spread_at_pick" | "potential_points"> & { label: string };
const TABS:Tab[]=["picks","card","standings","settings"];
const PHASES = [
 { id: "conference", name: "Conference Championships", tag: "CFB" },
 { id: "bowl", name: "Bowl Games", tag: "CFB" },
 { id: "cfp", name: "Playoff Games", tag: "CFP" },
] as const;
function formatLine(n:number){return n>0?"+"+n:String(n);}
function bowlChoice(game: BowlGame, market: Choice["market"], side: Choice["side"], line: number): Choice {
 const label = market === "spread" ? formatLine(line) : market === "moneyline" ? "ML" : side === "over" ? "Over" : "Under";
 return {
  market, side, label,
  selected_line: market === "moneyline" ? 0 : market === "total" ? Number(game.bowl.total) : line,
  spread_at_pick: line,
  potential_points: bowlPotentialPoints(market, line, game.bowl.phase === "cfp", Date.parse(game.commence_time) < Date.parse("2026-12-08T06:00:00Z")),
 };
}
function pickLabel(game:BowlGame,pick:BowlPick){
 if(pick.market==="total")return (pick.side==="over"?"Over ":"Under ")+pick.selected_line;
 const team=pick.side==="away"?game.away_team:game.home_team;
 return team+(pick.market==="moneyline"?" ML (spread "+formatLine(pick.spread_at_pick)+")":" "+formatLine(pick.selected_line));
}
function BowlMatchup({ game, pick, saving, showDate, onChoice, onPreview, favorite, favoriteLocked, onFavorite }: {
 game: BowlGame;
 pick?: BowlPick;
 saving: boolean;
 showDate: boolean;
 onChoice: (choice: Choice) => void;
 onPreview: () => void;
 favorite: boolean;
 favoriteLocked: boolean;
 onFavorite: () => void;
}) {
 const locked = Date.now() >= new Date(game.commence_time).getTime();
 const final = isFinalGame(game);
 const live = game.live_state === "in" && !final;
 const { away_spread: spread, total } = game.bowl;
 const matchup = game.away_team + matchupSeparator(game) + game.home_team;

 function marketCell(choice: Choice, label: string) {
  const chosen = pick?.market === choice.market && pick.side === choice.side;
  const points = choice.potential_points;
  const saved = chosen && pick && (locked || pick.locked_at) ? pick : null;
  const lockedLabel = saved ? saved.market === "moneyline" ? formatLine(saved.spread_at_pick) : formatLine(saved.selected_line) : "";
  return <button type="button" className="bowl-market-cell" aria-label={`${label} for ${points.toFixed(2)} points`}
   aria-pressed={chosen} disabled={locked || Boolean(pick?.locked_at) || saving} onClick={() => onChoice(choice)}>
   <strong><NumericText text={choice.label} /></strong>
   <small><NumericText text={`${points.toFixed(2)} pts`} /></small>
   {saved && <small className="locked-market-reference" title="Your locked line and potential points" aria-label={`Locked ${lockedLabel}, ${Number(saved.potential_points).toFixed(2)} points`}><NumericText text={`*${lockedLabel} · ${Number(saved.potential_points).toFixed(2)}`} /></small>}
  </button>;
 }

 return <MatchupCardFrame className="bowl-matchup-card">
  <div className="game-head compact-game-head">
   <div className="game-time-group">
    {final ? <span className="game-final-status">Final</span> : live
     ? <span className="game-live-status"><LivePeriodText game={game} /></span>
     : <span className="game-time"><NumericText text={showDate ? matchupDateFormatter.format(new Date(game.commence_time)) : timeText(game.commence_time)} /></span>}
   </div>
   <div className="matchup-preview-actions">
    <button type="button" className={`board-favorite-trigger${favorite ? " active" : ""}`} aria-label={favoriteLocked ? "Favorite team game" : favorite ? "Remove game from favorites" : "Add game to favorites"} aria-pressed={favorite} disabled={favoriteLocked} onClick={onFavorite}><Star size={18} strokeWidth={2} fill={favorite ? "#D4A72C" : "none"} aria-hidden="true"/></button>
    <button type="button" className="matchup-preview-trigger game-tracker-trigger" onClick={onPreview}>
     <span>{locked ? "GameTracker" : "Matchup Preview"}</span>
    </button>
   </div>
  </div>
  {game.bowl.label && game.bowl.label !== "Conference Championships" && <div className="bowl-event-name">{game.bowl.label}</div>}
  <div className="stacked-matchup" data-neutral-site={game.neutral_site || undefined} role="group" aria-label={matchup}>
   {(["away", "home"] as const).map(side => {
    const team = game[`${side}_team`];
    const teamSpread = spread == null ? null : side === "away" ? spread : -spread;
    return <div className={`team-row ${side}-row`} key={side}>
     <BoardTeamIdentity game={game} team={team} />
     {teamSpread == null ? <>
      <span className="bowl-market-cell" aria-label="Spread unavailable">—</span>
      <span className="bowl-market-cell" aria-label="Moneyline unavailable">—</span>
     </> : <>
      {marketCell(bowlChoice(game, "spread", side, teamSpread), `${team} spread ${formatLine(teamSpread)}`)}
      {marketCell(bowlChoice(game, "moneyline", side, teamSpread), `${team} moneyline`)}
     </>}
    </div>;
   })}
  </div>
  {total != null && <div className="bowl-total-row" role="group" aria-label={`Over / Under ${total}`}>
   <span><NumericText text={`Over / Under ${total}`} /></span>
   {marketCell(bowlChoice(game, "total", "over", 0), `Over ${total}`)}
   {marketCell(bowlChoice(game, "total", "under", 0), `Under ${total}`)}
  </div>}

 </MatchupCardFrame>;
}

function BowlCardPick({ game, pick, saving, onLock, onRemove, onPreview, readOnly = false }: {
 game: BowlGame;
 pick: BowlPick;
 saving: boolean;
 onLock: () => void;
 onRemove: () => void;
 onPreview: () => void;
 readOnly?: boolean;
}) {
 const team = pick.side === "away" ? game.away_team : game.home_team;
 const total = pick.market === "total";
 const locked = Date.now() >= new Date(game.commence_time).getTime();
 const final = isFinalGame(game);
 const matchup = (compact: boolean) => {
  const name = compact ? abbreviatedTeamName : displayTeamName;
  return `${name(game, game.away_team)}${matchupSeparator(game)}${name(game, game.home_team)} · ${hasPickScoreBug(game) ? final ? "Final" : "Live" : cardGameStateText(game, locked || Boolean(pick.locked_at))}`;
 };
 const market = pick.market === "moneyline" ? "ML" : total ? String(pick.selected_line) : formatLine(pick.selected_line);
 const pending = pick.result === "pending";
 const points = Number(pending ? pick.potential_points : pick.earned_points).toFixed(2);
 const result = { win: "W", loss: "L", push: "P", canceled: "Canceled" }[pick.result];
 return <PickCardRow gameId={game.id}
  logo={total ? <MatchupLogoPair game={game} /> : <TeamLogo url={logoForTeam(game, team)} name={team} />}
  title={total ? <span className="pick-title-team">{pick.side === "over" ? "Over" : "Under"}</span>
   : <ResponsiveTeamName game={game} team={team} className="pick-title-team" />}
  market={<><NumericText text={market} /><span className="bowl-pick-points" aria-label={`${pending ? "Potential" : "Earned"} ${points} points`}>
   <span className="bowl-points-dot" aria-hidden="true" /><NumericText text={`${points} pts`} />
  </span></>}
  meta={<ResponsiveText full={matchup(false)} compact={matchup(true)} wrapOnSmall />}
  actions={<>
   {hasPickScoreBug(game) ? <button type="button" className="pick-score-bug-button" aria-label="Open GameTracker" onClick={onPreview}><PickScoreBug game={game} pick={{ selected_team: team, pick_type: pick.market === "moneyline" ? "underdog" : "regular", result: pick.result === "win" || pick.result === "loss" || pick.result === "push" ? pick.result : "pending" }} spread={total ? null : pick.selected_line} neutralMarket={total} /></button>
    : result ? <span className={`badge pick-result-${pick.result}`}>{result}</span>
    : pick.locked_at || locked ? <LockedPickIndicator /> : readOnly ? null : <>
     <button type="button" className="manual-pick-lock" disabled={saving} aria-label={`Lock ${pickLabel(game, pick)}`} onClick={onLock}>
      <span>Lock</span><Lock size={13} aria-hidden="true" />
     </button>
     <button type="button" className="icon-btn" disabled={saving} aria-label={`Remove ${pickLabel(game, pick)}`} onClick={onRemove}><X size={16} aria-hidden="true" /></button>
    </>}
  </>}
 />;
}

export default function BowlChallengeApp(){
 const router=useRouter(),params=useSearchParams();
 const fromUrl=params.get("view") as Tab|null;
 const [tab,setTab]=useState<Tab>(fromUrl&&TABS.includes(fromUrl)?fromUrl:"picks");
 const [board,setBoard]=useState<Board|null>(null);
 const [cardView,setCardView]=useState<"mine"|"group">("mine");
 const favorites = useFavorites(board?.profileId,"bowl");
 const [saveError,setError]=useState(""),[savingTiebreak,setSavingTiebreak]=useState(false);
 const [day, setDay] = useState("");
 const [editingPick, setEditingPick] = useState<Set<string>>(() => new Set());
 const [loadError, setLoadError] = useState("");
 const error = saveError || loadError;
 const [preview,setPreview]=useState<BowlGame|null>(null);
 const [tiebreak,setTiebreak]=useState("");
 const [pendingPicks, setPendingPicks] = useState<Record<string, BowlPick>>({});
 const savingGames = useRef(new Set<string>());
 const pickRevision = useRef(0);
 const refresh=useCallback(async()=>{
   const revision = pickRevision.current;
   const token=getClientSessionToken();
   if(!token){router.push("/bowl-challenge/login");return;}
   try{
    const res=await fetch("/api/bowl-challenge",{headers:{Authorization:"Bearer "+token},cache:"no-store"});
    const payload=await res.json();
    if(!res.ok)throw Error(payload.error||"Unable to load Bowl Challenge.");
    if (revision !== pickRevision.current) return;
    setLoadError("");
    setBoard(payload);setTiebreak(value=>value||String(payload.myTiebreak??""));
   }catch(e){if (revision === pickRevision.current) setLoadError(e instanceof Error?e.message:"Unable to load Bowl Challenge.");}
 },[router]);
 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{
  const interval=window.setInterval(()=>{void refresh();},60000);
  return()=>clearInterval(interval);
 },[refresh]);

 async function post(action: object) {
  const response = await fetch("/api/bowl-challenge", {
   method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + getClientSessionToken() },
   body: JSON.stringify(action),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Save failed");
  return data;
 }

 async function savePick(game: BowlGame, choice: Choice) {
  if (!board || savingGames.current.has(game.id)) return;
  savingGames.current.add(game.id);
  setError("");
  const { market, side, selected_line, spread_at_pick, potential_points } = choice;
  const optimistic: BowlPick = {
   id: myByGame.get(game.id)?.id ?? game.id, game_id: game.id, profile_id: board.profileId,
   market, side, selected_line, spread_at_pick, potential_points, result: "pending", earned_points: 0, graded_at: null,
  };
  setPendingPicks(previous => ({ ...previous, [game.id]: optimistic }));
  try {
   const { pick } = await post({ action: "save", gameId: game.id, market, side }) as { pick?: BowlPick };
   if (!pick) { await refresh(); return; }
   pickRevision.current += 1;
   setBoard(previous => previous && {
    ...previous,
    picks: [...previous.picks.filter(saved => saved.profile_id !== pick.profile_id || saved.game_id !== pick.game_id), pick],
   });
  } catch (e) {
   setError(e instanceof Error ? e.message : "Could not save your pick.");
  } finally {
   savingGames.current.delete(game.id);
   setPendingPicks(previous => {
    const next = { ...previous };
    delete next[game.id];
    return next;
   });
  }
 }

 async function updateCardPick(game: BowlGame, pick: BowlPick, action: "lock" | "remove") {
  if (savingGames.current.has(game.id)) return;
  if (action === "lock" && !window.confirm(`Lock ${pickLabel(game, pick)}? A locked pick cannot be changed or removed.`)) return;
  savingGames.current.add(game.id);
  setEditingPick(previous => new Set(previous).add(game.id));
  setError("");
  try {
   const { pick: saved } = await post({ action, gameId: game.id, pickId: pick.id, updatedAt: pick.updated_at }) as { pick?: BowlPick };
   pickRevision.current += 1;
   setBoard(previous => previous && {
    ...previous,
    picks: previous.picks.flatMap(entry => entry.id === pick.id ? saved ? [saved] : [] : [entry]),
   });
  } catch (e) {
   setError(e instanceof Error ? e.message : "Could not update your pick.");
  } finally {
   savingGames.current.delete(game.id);
   setEditingPick(previous => {
    const next = new Set(previous);
    next.delete(game.id);
    return next;
   });
  }
 }

 async function saveTiebreak() {
  setSavingTiebreak(true);
  setError("");
  try {
   await post({ action: "tiebreak", total: Number(tiebreak) });
   await refresh();
  } catch (e) {
   setError(e instanceof Error ? e.message : "Could not save your tiebreaker.");
  } finally {
   setSavingTiebreak(false);
  }
 }
 function selectTab(next:Tab){setTab(next);router.replace("/bowl-challenge?view="+next,{scroll:false});}
 function onLeagueSelect(league:LeagueMembership){if(league.slug!=="bowl-challenge")router.push(league.homePath+"?view="+tab);}
 const myByGame = useMemo(() => {
  const byGame = new Map(board?.picks.filter(pick => pick.profile_id === board.profileId).map(pick => [pick.game_id, pick]));
  for (const pick of Object.values(pendingPicks)) byGame.set(pick.game_id, pick);
  return byGame;
 }, [board, pendingPicks]);
 const games = board?.games ?? [];
 const days = [...new Set(games.map(game => gameDayKey(game.commence_time)))].sort();
 const today = gameDayKey(new Date().toISOString());
 const selectedDay = days.includes(day) ? day : days.find(d => d >= today) || days[days.length - 1] || "";
 const dayGames = games.filter(game => gameDayKey(game.commence_time) === selectedDay);
 const favoriteGames = dayGames.filter(game => favorites.isFavorite(game));
 const renderGame = (game: BowlGame, showDate: boolean) => <BowlMatchup key={game.id} game={game} pick={myByGame.get(game.id)} saving={Boolean(pendingPicks[game.id]) || editingPick.has(game.id)} showDate={showDate} favorite={favorites.isFavorite(game)} favoriteLocked={favorites.teamFavorite(game)} onFavorite={() => favorites.toggleGame(game)} onPreview={() => setPreview(game)} onChoice={choice => void savePick(game,choice)} />;
 const isArmyNavy = (game: BowlGame) => game.bowl.label === "Army-Navy Game";
 const visiblePhases = [
  ...PHASES.map(phase => ({
   ...phase, games: dayGames.filter(game => game.bowl.phase === phase.id && !isArmyNavy(game)),
  })),
  { id: "army-navy", name: "Army-Navy Game", tag: "CFB", games: dayGames.filter(isArmyNavy) },
 ].filter(phase => phase.games.length > 0);
 const header=<header className="scoreboard-header bowl-scoreboard-header"><div className="scoreboard-main">
    <HeaderLeaguePicker activeSlug="bowl-challenge" currentTab={tab as LeagueTab} onSelect={onLeagueSelect}/>
    <div className="header-actions"><div className="header-slate"><span className="bowl-header-label">Bowl Challenge</span></div></div>
  </div></header>;
 const nav=<PrimaryBottomNav activeTab={tab} counts={{}} onSelect={selectTab}/>;
 return <div className="app-shell bowl-app">
   <AppChrome header={header} nav={nav}/>
   <main className="container">
     {tab !== "picks" && error && <div className="error-card" role="alert">{error}</div>}
     {tab !== "picks" && !board && !error && <div className="bowl-empty">Loading postseason games…</div>}
     {tab === "picks" && <section className="panel picks-panel board-view">
      <div className="section-tabs bowl-board-title">
       <h1>Pick Board</h1>
      </div>
      {error && <div className="error-card" role="alert">{error}</div>}
      {!board && !error && <div className="empty-state board-empty-state" role="status">Loading postseason games…</div>}
      {board && <>
       <div className="picks-top-controls board-sticky-controls">
        <BoardDaySelector days={days} value={selectedDay} today={today} onChange={setDay} />
       </div>
       <div className="pick-board-content-surface">
        {visiblePhases.length === 0 && favoriteGames.length === 0 ? <div className="empty-state board-empty-state bowl-board-empty">
         Games will appear when the official matchups are scheduled.
        </div> : <div className="game-days board-league-days">
         {favoriteGames.length > 0 && <BoardLeagueSection league="Favorites" label="Favorites" favorite>{favoriteGames.map(game => renderGame(game,false))}</BoardLeagueSection>}
         {visiblePhases.map(phase => <BoardLeagueSection key={phase.id} league={phase.tag} label={phase.name}>
           {phase.games.map(game => renderGame(game,false))}
         </BoardLeagueSection>)}
        </div>}
       </div>
      </>}
     </section>}
     {tab === "card" && <section className="panel card-panel">
      <SectionTabs items={[{id:"mine",label:"My Card"},{id:"group",label:"League Cards"}]} value={cardView} onChange={value=>setCardView(value==="group"?"group":"mine")} />
      {board && cardView === "mine" && <div className="pick-section">
       <h3>Picks</h3>
       {myByGame.size === 0 && <p className="muted card-empty-picks">None yet.</p>}
       {[...games].sort((a, b) => Date.parse(a.commence_time) - Date.parse(b.commence_time)).map(game => {
        const pick = myByGame.get(game.id);
        return pick && <BowlCardPick key={game.id} game={game} pick={pick} onPreview={() => setPreview(game)}
         saving={Boolean(pendingPicks[game.id]) || editingPick.has(game.id)}
         onLock={() => void updateCardPick(game, pick, "lock")} onRemove={() => void updateCardPick(game, pick, "remove")} />;
       })}
      </div>}
      {board && cardView === "group" && <div className="group-list">{[...board.standings].sort((a,b)=>a.name.localeCompare(b.name)).map(player=> <div className="group-card" key={player.id}><h3>{player.name}</h3>{!board.picks.some(p=>p.profile_id===player.id) && <p className="muted group-empty-picks">No picks yet.</p>}{[...games].sort((a,b)=>Date.parse(a.commence_time)-Date.parse(b.commence_time)).map(game=>{const pick=player.id===board.profileId?myByGame.get(game.id):board.picks.find(p=>p.profile_id===player.id&&p.game_id===game.id);return pick && <BowlCardPick key={game.id} game={game} pick={pick} saving={false} readOnly onPreview={()=>setPreview(game)} onLock={()=>{}} onRemove={()=>{}}/>;})}</div>)}</div>}
     </section>}
     {board && tab === "standings" && <section className="panel standings-panel">
      <div className="section-tabs bowl-board-title"><h1>Standings</h1></div>
      <div className="subsection bank-section bank-week-section">
       <div className="bank-week-results bowl-standings">
        <div className="bank-results-labels"><span>Player</span><span>Points</span><span aria-hidden="true" /></div>
        {board.standings.map(player => <details className="bank-player-result" key={player.id}>
         <summary><strong className="bank-result-player">{player.rank}. {player.name}</strong><span className="bank-result-record"><NumericText text={Number(player.total).toFixed(2)} /></span><ChevronDown size={16} /></summary>
         {board.picks.filter(p => p.profile_id === player.id).length === 0 && <p className="muted">No picks yet.</p>}
         {[...games].sort((a, b) => Date.parse(a.commence_time) - Date.parse(b.commence_time)).map(game => {
          const pick = player.id === board.profileId ? myByGame.get(game.id) : board.picks.find(p => p.profile_id === player.id && p.game_id === game.id);
          return pick && <BowlCardPick key={game.id} game={game} pick={pick} saving={false} readOnly onPreview={() => setPreview(game)} onLock={() => {}} onRemove={() => {}} />;
         })}
        </details>)}
       </div>
      </div>
     </section>}
     {board && tab === "settings" && <SettingsPanel appSlug="bowl-challenge" currentUser={board.profile || {id:board.profileId,username:"",display_name:board.standings.find(p=>p.id===board.profileId)?.name || "Player"}} leagueName="Just Cover Bowl Challenge" rules={ruleSections("bowl-challenge")} rulesLoading={false} loginPath="/bowl-challenge/login" onCountsChanged={()=>{}} hideAcceptedBets={false} onHideAcceptedBetsChange={()=>{}} selectedLeagueSlug="bowl-challenge" onLeagueSelect={onLeagueSelect} favoriteTeams={favorites.teams} favoriteTeamGames={games} onFavoriteTeamToggle={favorites.toggleTeam} leagueExtra={<details className="settings-card settings-detail">
        <summary><span className="settings-leading-icon"><ScrollText size={17} /></span><span className="settings-row-copy"><strong>National Championship Tiebreaker</strong></span><ChevronDown className="settings-detail-chevron" size={17} /></summary>
        <div className="settings-detail-body bowl-tiebreak-body"><label htmlFor="bowl-tiebreak">Predicted combined final score</label>
         <div className="bowl-tiebreak"><input id="bowl-tiebreak" className="input" type="number" min="0" max="250" value={tiebreak} onChange={e => setTiebreak(e.target.value)} />
          <button type="button" className="btn" disabled={savingTiebreak || tiebreak === ""} onClick={() => void saveTiebreak()}>Save</button></div>
        </div>
       </details>} />}
   </main>
   {preview&&(Date.now()>=new Date(preview.commence_time).getTime()?
     <GameTracker game={preview} appSlug="friends" onClose={()=>setPreview(null)}/>:
     <MatchupPreview game={preview} onClose={()=>setPreview(null)} modelGroup="friends"/>)}
 </div>;
}
