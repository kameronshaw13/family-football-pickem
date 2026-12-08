import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");

test("all sports use one matchup card shell in Picks and Side Bets", () => {
  const frame = read("components/MatchupCardFrame.tsx");
  const picks = read("components/PickemPickViews.tsx");
  const bets = read("components/PickemSideBetViews.tsx");
  assert.match(frame, /game-card matchup-card/);
  assert.match(picks, /<MatchupCardFrame className=/);
  assert.match(bets, /<MatchupCardFrame className=/);
  assert.match(picks, /disabled=\{!awaySelectable\}/);
  assert.match(bets, /disabled=\{disabled\}/);
});

test("matchup surface and popup tokens are defined once in foundations", () => {
  const foundations = read("app/ui-foundations.css");
  const details = read("app/ui-details.css") + read("app/ui-experience.css");
  for (const token of [
    "--matchup-header-surface", "--matchup-team-surface",
    "--matchup-divider", "--matchup-section-divider",
    "--detail-header-height", "--detail-header-surface",
    "--detail-header-ink"
  ]) {
    assert.ok(foundations.includes(token + ":"), token + " missing from foundations");
    assert.ok(details.includes(token), token + " unused in detail styling");
  }
  assert.match(foundations, /--notification-surface: #cf3f39/);
  assert.match(details, /--matchup-header-surface: var\(--canvas\)/);
  assert.match(details, /--matchup-team-surface: #fff/);
  assert.match(details, /\.picks-panel \.game-card:not\(\.locked-out\)/);
});

test("fixed bottom navigation and round count badges retain their geometry", () => {
  const foundations = read("app/ui-foundations.css");
  assert.match(foundations, /\.primary-nav \{[^}]*position: fixed !important/);
  assert.match(foundations, /\.notification-badge \{[^}]*border-radius: var\(--ui-radius-circle\)/);
  assert.match(foundations, /\.notification-badge-value \{[^}]*place-items: center/);
});

test("GameTracker and Player Profile close buttons share an actual component", () => {
  const profiles = read("components/PlayerProfiles.tsx");
  const tracker = read("components/GameTracker.tsx");
  assert.match(profiles, /<GameDetailClose\b/);
  assert.match(tracker, /<GameDetailHeader\b/);
  assert.match(read("components/GameDetailPresentation.tsx"), /<GameDetailClose\b/);
});

test("side bet batch, presentation and lock enhancements share league/week lookup", () => {
  const helper = read("lib/clientLeagueContext.ts");
  for (const file of [
    "components/SideBetBatchEnhancements.tsx",
    "components/SideBetBatchPresentationEnhancement.tsx",
    "components/WeekScopeAndManualLockEnhancements.tsx"
  ]) {
    const source = read(file);
    assert.match(source, /from "@\/lib\/clientLeagueContext"/);
    assert.doesNotMatch(source, /function selectedWeekFromHeader\(/);
  }
  assert.match(helper, /export function selectedWeekFromHeader\(/);
  assert.match(helper, /export function appSlugFromPath\(/);
});

 test("shared control dimensions use canonical foundation tokens", () => {
  const foundations = read("app/ui-foundations.css");
  const board = read("app/ui-board-refinements.css");
  const experience = read("app/ui-experience.css");
  const settings = read("app/ui-settings-base.css");
  assert.match(foundations, /\.custom-select-option \{[^}]*height: var\(--ui-menu-option-height\)/);
  assert.match(board, /height: var\(--ui-league-heading-height\)/);
  assert.match(experience, /min-height: var\(--ui-day-height\)/);
  assert.match(experience, /flex-basis: var\(--ui-day-width-narrow\)/);
  assert.match(settings, /min-height: var\(--ui-rule-heading-height\)/);
  assert.match(read("components/SectionTabs.tsx"), /aria-pressed=\{value === item.id\}/);
});

 test("all matchup boards share the header shell and preview action", () => {
  const header = read("components/BoardMatchupHeader.tsx");
  assert.match(header, /game-head compact-game-head/);
  assert.match(header, /game-time-group/);
  assert.match(header, /matchup-preview-trigger/);
  for (const path of ["components/PickemPickViews.tsx", "components/PickemSideBetViews.tsx", "components/BowlChallengeApp.tsx", "components/BasketballFeatured.tsx"]) {
    const source = read(path);
    assert.match(source, /<BoardMatchupHeader\b/);
    assert.match(source, /<BoardPreviewButton\b/);
  }
  const sideBets = read("components/PickemSideBetViews.tsx");
  assert.match(sideBets, /<BoardTeamIdentity\b/);
  assert.match(sideBets, /<LivePeriodText\b/);
  assert.match(read("app/ui-board-refinements.css"), /:is\(\.board-filter-row, \.side-bet-filter-row\)/);
});

 test("pick rows share a single presentation component without changing editable hooks", () => {
  const row = read("components/PickCardRow.tsx");
  assert.match(row, /className="pick-card" data-game-id/);
  assert.match(row, /className="pick-row-actions"/);
  assert.match(row, /variant === "league"/);
  assert.match(row, /variant === "bank"/);
  assert.match(read("components/PickemPickViews.tsx"), /<PickCardRow variant="league"/);
  assert.match(read("components/PickemStandingsViews.tsx"), /variant="bank"/);
  assert.match(read("components/BowlChallengeApp.tsx"), /variant=\{readOnly \? "league" : "mine"\}/);
  assert.match(read("app/ui-foundations.css"), /--ui-card-section-height: 32px/);
});

 test("all game detail screens share chrome without sharing data logic", () => {
  const shared = read("components/GameDetailPresentation.tsx");
  assert.match(shared, /<GameDetailClose\b/);
  assert.match(shared, /aria-pressed/);
  for (const path of ["components/GameTracker.tsx", "components/BasketballGameDetails.tsx", "components/MatchupPreview.tsx", "components/NflMatchupPreview.tsx", "components/BasketballMatchupPreview.tsx"]) {
    const source = read(path);
    assert.match(source, /<GameDetailHeader\b/);
    assert.match(source, /<GameDetailTabs\b/);
  }
  for (const path of ["components/GameTracker.tsx", "components/BasketballGameDetails.tsx"]) {
    assert.match(read(path), /<GameDetailTeamSelector\b/);
    assert.match(read(path), /<GameDetailTeamStats\b/);
  }
});

 test("settings use shared row summary and control geometry", () => {
  const shared = read("components/SettingsPresentation.tsx");
  assert.match(shared, /<summary>/);
  assert.match(shared, /settings-detail-chevron/);
  for (const path of ["components/SettingsPanel.tsx", "components/FavoriteTeamsSettings.tsx", "components/BowlChallengeApp.tsx"]) assert.match(read(path), /<SettingsDetailSummary\b/);
  for (const path of ["components/LeagueSwitcher.tsx", "components/PushNotificationControls.tsx"]) assert.match(read(path), /<SettingsRowIcon\b/);
  assert.match(read("app/ui-settings-base.css"), /min-height: var\(--ui-settings-row-height\)/);
  assert.match(read("components/FavoriteTeamsSettings.tsx"), /favorite-team-logo/);
});

test("mobile board tabs share the height used by sticky league headings", () => {
  const foundations = read("app/ui-foundations.css");
  const board = read("app/ui-board-refinements.css");
  assert.match(foundations, /height: var\(--ui-board-tab-height\)/);
  assert.match(board, /height: var\(--ui-board-tab-height\)/);
  assert.match(board, /top: calc\(env\(safe-area-inset-top\) \+ var\(--header-height\) \+ var\(--ui-board-tab-height\)\)/);
  assert.match(board, /bottom: calc\(var\(--nav-height\) \+ env\(safe-area-inset-bottom\)\) !important/);
  assert.match(board, /\.game-list\[hidden\] \{ display: none !important; \}/);
  assert.match(read("components/BoardDaySelector.tsx"), /prefers-reduced-motion: reduce/);
  assert.match(read("components/MenuSelect.tsx"), /triggerRef\.current\?\.focus/);
});
