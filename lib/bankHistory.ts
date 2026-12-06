import type { BankEntry, SideBet } from "./types.ts";
import { oppositeAmericanOdds, oppositeTotalSide, sideBetCreatorProfit } from "./sideBetMarkets.ts";

export type BankHistoryGame = {
  historyKey: string;
  carryoverLabel?: string;
  gameId: string;
  league: string;
  commenceTime: string;
  awayTeam: string;
  homeTeam: string;
  betCount: number;
  betCounts: Record<string, number>;
  amounts: Record<string, number>;
  winningSelections: Array<{ team: string; spread: number; marketType: "spread" | "moneyline" | "total"; odds: number; totalPoints?: number | null; totalSide?: "over" | "under" | null }>;
  selections: Record<string, { team: string; spread: number; marketType: "spread" | "moneyline" | "total"; odds: number; totalPoints?: number | null; totalSide?: "over" | "under" | null }>;
};

export type BankReset = {
  week: number;
  user_id: string;
  opening_balance: number;
  note?: string | null;
  settlement_week?: number | null;
  settlement_amount?: number | null;
};

export type BankHistoryWeek = {
  week: number;
  openingBalances: Record<string, number>;
  payoutAmounts: Record<string, number>;
  weeklyAmounts: Record<string, number>;
  appCosts?: Record<string, number>;
  openingAppCosts?: Record<string, number>;
  games: BankHistoryGame[];
  totals: Record<string, number>;
};

type HistorySideBet = SideBet & {
  game?: {
    league?: string | null;
    commence_time?: string | null;
    away_team?: string | null;
    home_team?: string | null;
  };
};

function addAmount(amounts: Record<string, number>, userId: string, amount: number) {
  amounts[userId] = Number(amounts[userId] || 0) + Number(amount || 0);
}

function ensureWeek(map: Map<number, BankHistoryWeek>, week: number) {
  let row = map.get(week);
  if (!row) {
    row = { week, openingBalances: {}, payoutAmounts: {}, weeklyAmounts: {}, games: [], totals: {} };
    map.set(week, row);
  }
  return row;
}

export function buildBankHistory(bankEntries: BankEntry[], sideBets: HistorySideBet[], bankResets: BankReset[] = [], football2026 = false) {
  const byWeek = new Map<number, BankHistoryWeek>();
  const gameMaps = new Map<number, Map<string, BankHistoryGame>>();

  for (const reset of bankResets) {
    const week = Number(reset.week);
    if (!Number.isFinite(week)) continue;
    const opening = ensureWeek(byWeek, week);
    opening.openingBalances[reset.user_id] = Number(reset.opening_balance || 0);
    if (football2026 && week === 15 && Number(reset.opening_balance) > 0 && /\bApp Cost\s*\+/i.test(reset.note || "")) {
      (opening.openingAppCosts ||= {})[reset.user_id] = Number(reset.opening_balance);
    }
    if (football2026 && week === 15 && Number(reset.opening_balance) === -5) {
      (opening.openingAppCosts ||= {})[reset.user_id] = -5;
      const prior = ensureWeek(byWeek, 14);
      (prior.appCosts ||= {})[reset.user_id] = -5;
      addAmount(prior.totals, reset.user_id, -5);
    }
    if (reset.settlement_week != null && reset.settlement_amount != null) {
      const settlementWeek = Number(reset.settlement_week);
      const payout = Number(reset.settlement_amount);
      if (Number.isInteger(settlementWeek) && Number.isFinite(payout)) {
        const settlement = ensureWeek(byWeek, settlementWeek);
        addAmount(settlement.payoutAmounts, reset.user_id, payout);
        addAmount(settlement.totals, reset.user_id, payout);
      }
    }
  }

  for (const entry of bankEntries || []) {
    const week = Number(entry.week);
    if (!Number.isFinite(week)) continue;
    const row = ensureWeek(byWeek, week);
    addAmount(row.weeklyAmounts, entry.user_id, Number(entry.amount || 0));
    addAmount(row.totals, entry.user_id, Number(entry.amount || 0));
  }

  for (const bet of sideBets || []) {
    if (bet.status !== "settled" || bet.result === "push" || !bet.accepted_by || !bet.winner_id) continue;
    const carryover = football2026 && Number(bet.week) === 14 && /panthers/i.test(String(bet.game?.away_team || bet.creator_team || '') + ' ' + String(bet.game?.home_team || bet.offered_team || '')) && /buccaneers/i.test(String(bet.game?.away_team || bet.creator_team || '') + ' ' + String(bet.game?.home_team || bet.offered_team || ''));
    const week = carryover ? 15 : Number(bet.week);
    if (!Number.isFinite(week)) continue;

    const loserId = bet.winner_id === bet.creator_id ? bet.accepted_by : bet.creator_id;
    const transfer = bet.winner_id === bet.creator_id ? sideBetCreatorProfit(bet) : Number(bet.amount || 0);
    if (!Number.isFinite(transfer) || transfer < 0) continue;

    const row = ensureWeek(byWeek, week);
    let games = gameMaps.get(week);
    if (!games) {
      games = new Map<string, BankHistoryGame>();
      gameMaps.set(week, games);
    }

    const creatorOdds = Number(bet.creator_odds ?? 100);
    const marketType = bet.market_type === "moneyline" ? "moneyline" as const : bet.market_type === "total" ? "total" as const : "spread" as const;
    const historyKey = [
      bet.game_id,
      marketType,
      bet.creator_team,
      marketType === "total" ? Number(bet.total_points || 0) : Number(bet.creator_spread || 0),
      marketType === "total" ? String(bet.creator_total_side || "over") : "",
      Number.isFinite(creatorOdds) ? creatorOdds : 100
    ].join("|");

    let game = games.get(historyKey);
    if (!game) {
      game = {
        historyKey,
        ...(carryover ? { carryoverLabel: 'Week 14: MNF' } : {}),
        gameId: bet.game_id,
        league: String(bet.game?.league || ""),
        commenceTime: String(bet.game?.commence_time || ""),
        awayTeam: String(bet.game?.away_team || bet.offered_team || ""),
        homeTeam: String(bet.game?.home_team || bet.creator_team || ""),
        betCount: 0,
        betCounts: {},
        amounts: {},
        winningSelections: [],
        selections: {}
      };
      games.set(historyKey, game);
      row.games.push(game);
    }

    game.betCount += 1;
    const creatorWon = bet.winner_id === bet.creator_id;
    const winningTeam = creatorWon ? bet.creator_team : bet.offered_team;
    const rawWinningSpread = Number(creatorWon ? bet.creator_spread : bet.offered_spread);
    const winnerOdds = creatorWon ? creatorOdds : oppositeAmericanOdds(creatorOdds);
    const winningTotalSide = marketType === "total"
      ? (creatorWon ? (bet.creator_total_side || "over") : oppositeTotalSide(bet.creator_total_side || "over"))
      : null;
    const winningSelection = {
      team: winningTeam,
      spread: Number.isFinite(rawWinningSpread) ? rawWinningSpread : 0,
      marketType,
      odds: Number.isFinite(winnerOdds) ? winnerOdds : 100,
      totalPoints: marketType === "total" ? Number(bet.total_points || 0) : null,
      totalSide: winningTotalSide
    };
    if (!game.winningSelections.some((selection) =>
      selection.team === winningSelection.team &&
      selection.spread === winningSelection.spread &&
      selection.marketType === winningSelection.marketType &&
      selection.odds === winningSelection.odds &&
      selection.totalPoints === winningSelection.totalPoints &&
      selection.totalSide === winningSelection.totalSide
    )) game.winningSelections.push(winningSelection);
    game.selections[bet.creator_id] = {
      team: bet.creator_team,
      spread: Number(bet.creator_spread || 0),
      marketType,
      odds: Number.isFinite(creatorOdds) ? creatorOdds : 100,
      totalPoints: marketType === "total" ? Number(bet.total_points || 0) : null,
      totalSide: marketType === "total" ? (bet.creator_total_side || "over") : null
    };
    game.selections[bet.accepted_by] = {
      team: bet.offered_team,
      spread: Number(bet.offered_spread || 0),
      marketType,
      odds: oppositeAmericanOdds(Number.isFinite(creatorOdds) ? creatorOdds : 100),
      totalPoints: marketType === "total" ? Number(bet.total_points || 0) : null,
      totalSide: marketType === "total" ? oppositeTotalSide(bet.creator_total_side || "over") : null
    };
    game.betCounts[bet.creator_id] = Number(game.betCounts[bet.creator_id] || 0) + 1;
    game.betCounts[bet.accepted_by] = Number(game.betCounts[bet.accepted_by] || 0) + 1;
    addAmount(game.amounts, bet.winner_id, transfer);
    addAmount(game.amounts, loserId, -transfer);
    addAmount(row.totals, bet.winner_id, transfer);
    addAmount(row.totals, loserId, -transfer);
  }

  return Array.from(byWeek.values())
    .map((row) => ({
      ...row,
      games: [...row.games].sort((a, b) =>
        new Date(a.commenceTime || 0).getTime() - new Date(b.commenceTime || 0).getTime()
      )
    }))
    .sort((a, b) => b.week - a.week);
}
