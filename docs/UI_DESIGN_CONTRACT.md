# Pick'em UI Design Contract

Every page (football, basketball, Shaw, Friends and Caleb family) uses the same app-wide design tokens. This is the one source of truth for future styling changes.

## Where rules live
- `app/ui-foundations.css` — canonical variables (font, palette, spacing, page geometry and corner radius), plus base elements
- `app/ui-components.css` — shared controls, cards, rows and tables
- `app/ui-details.css` — game sheets and feature-specific styling, plus deliberate final flat-component overrides

Do not create another `*-polish.css` or `*-fixes.css` file for cosmetic changes. Modify the appropriate existing owner, preferring variables over one-off measurements.

## Spacing
| Token | Size | Use |
|---|---:|---|
| `--ui-space-1` | 4px | icon-to-text and close metadata |
| `--ui-space-2` | 8px | compact row and control internals |
| `--ui-space-3` | 12px | page gutter and standard card inset |
| `--ui-space-4` | 16px | major element grouping |
| `--ui-space-5` | 24px | major vertical separation |

Legacy `--space-1..5` are compatibility aliases, not a competing scale. Page, bank and pick insets use `--ui-space-3` unless a component-specific density requirement is documented. Avoid mixing named tokens and arbitrary 11/14/15px paddings within the same row family.

## Shape
- Main app cards, inputs and buttons have subtle 4px corners, not pill silhouettes. Use `--ui-radius-box` for surfaces and `--ui-radius-control` / `--ui-radius-action` for controls.
- Bet scope and status filter buttons use the pill-shaped `--ui-radius-filter: 999px`.
- Compact badges (including W/L/P) and weekday labels use crisp 2px corners (`--ui-radius-label`).
- Connected pick rows, board edges, table rows and dividers remain flat so the app reads as one organized layout.
- GameTracker and Matchup Preview retain their 6px internal corner treatment. Circular shapes remain reserved for actual dots and avatars.
- Player profiles use a 4px gap below the fixed header and scroll internally above bottom navigation. The period selector belongs above the record, not in the panel header. The side bet sender fills the content area.
- Circular status indicators (e.g. score dots, avatars): `--ui-radius-circle: 50%`, only where meaning requires round shape
- Dividers, rather than individually outlined pill cards, separate rows
- Preserve controlled component interaction and safe-area padding; no sticky-nav movement

## Typography
- `--font-display` references Roboto Slab, loaded once in `app/layout.tsx`
- Maintain tabular numerals and alignment for scores, spreads and money amounts
- No ad-hoc per-screen font family substitutions without an explicit reason

## History data
- NFL and CFB matchup previews share a fourth Line Movement tab. Show recorded spread changes with Central-time timestamps; never invent historical change times from the current line.
- Merge duplicate imported game scores and spreads independently. Read every history page before merging so later weeks cannot disappear behind a row cap.
- For duplicate display rows, preserve explicit overrides, then prefer DraftKings over generic market lines. Keep score and line source timestamps separate; a final-score refresh is not a line update. Keep saved pick and bet terms intact.

## GameTracker
- NFL and CFB share one component and style rules. The header contains logos and scores, with the home logo to the right of its score. Faint team colors fade inward to the themed panel; score weight is 700.
- Final is plain themed text. Box-score selectors use a full outline and subtle selected fill.
- Player tables have one category/stat header row, a 152px name column and centered 44px stat columns. Extra columns scroll within the table.
- A quarter header connects directly to its first drive. Metadata dots align to the text center. Play clocks match description size while keeping muted color.
- Kickoff positions name the kicking yard line, using explicit play text before structured field position. Missing numeric data stays unavailable rather than becoming zero.

## Safeguards
- No changes to betting, scoring, side-bet expiry or banking calculations in a styling pass
- Run `npm run check:code`, `npm run audit:css`, `npm run audit:modules` and production build
- Before changing visual geometry, compare at 320, 360, 375, 390 and 430px plus tablet in light/dark modes
- Never merge overlapping style patches solely because a build passes; visually verify high-touch flows

## Shared game detail controls and basketball views (November 1, 2026)
- `GameDetailClose` is the only close control for CFB/NFL and CBB/NBA detail sheets. Its visible square is 28px and its X is 14px; an invisible extension preserves a 44px touch area. Do not add per-sheet button sizing overrides.
- Basketball pregame previews and live trackers are independent components. Preview has Analytics, Form, History, and Line Movement, while GameTracker has Live/Shot Chart, Scoring, Plays, and Box Score.
- Form result squares use the same `badge pick-result-*` classes as My Card and League Card. ATS results are plain colored letters. Missing saved spreads stay unavailable.
- History shows venue labels once in the team rows; do not restore a second Home/Away label above the score.
- Basketball box-score stat columns are 44px with a 152px player column; horizontal scrolling stays inside the table. Team selectors use provider abbreviations and full team names remain in the body.
- Shot locations come only from valid ESPN field-goal coordinates. Reject missing/sentinel coordinates and do not infer a location from text. Made shots are open circles; misses are X marks. Current-period selection follows quarter/half changes automatically, while All periods retains the full game.
- The shot chart remains accessible after the game ends. Long heaves extend the court instead of being moved or dropped.

## Shared control dimensions (December 8, 2026)

These canonical tokens preserve the current compact geometry and are checked by the CSS audit. They apply to shared controls across football, basketball, Bowl Challenge and Games of the Week, not to fixed bottom navigation or sport-specific data tables.

| Token | Value | Use |
|---|---:|---|
| `--ui-menu-option-height` | 38px | Standard dropdown rows |
| `--ui-menu-heading-height` | 28px | Grouped dropdown labels |
| `--ui-menu-text-size` / `--ui-menu-text-weight` | 12px / 700 | Default selector text |
| `--ui-league-heading-height` | 48px | Shared board league and Favorites header |
| `--ui-board-tab-height` | 45px | Sticky board header offset |
| `--ui-day-height` | 51px | Day strip and selected day |
| `--ui-day-width` / `--ui-day-width-narrow` | 92px / 88px | Day strip centering, narrow phones |
| `--ui-rule-heading-height` | 39px | Full-width league rule rows |

Preserve the existing blue-grey chrome, cream matchup headers, white team rows and flat divider ownership. The actual light-theme palette is owned by ui-experience.css. Do not introduce feature-specific variants of these shared dimensions; document and test responsive exceptions. Shared SectionTabs exposes its selected state without changing the navigation layout.

## Phase 2: board presentation ownership

Pick Board, Side Bets, Bowl Challenge and Games of the Week use BoardMatchupHeader and BoardPreviewButton for the same compact status/neutral-site/header action structure. Pick Board and Bowl Challenge use BoardFavoriteButton for the same star and pressed state. BoardTeamIdentity owns team logo, rank and name, including the Side Bets live-score wrapper. Both filter rows share selected-cell fills, grouped separators and conference text sizing; their distinct controls and business logic remain independent. Keep the side bet live score and market simultaneously visible. Missing market quotes display a dash, not zero. Preserve the selected game day, original locking and grading behavior and read-only or disabled states.

## Phase 3: card and standings presentation

PickCardRow owns the title, market, metadata and result slots for editable picks, league cards and bank weekly results. Preserve existing DOM hooks for manual lock and no-submission rows; read-only rows must not gain editable actions. Bowl Challenge read-only cards use the same league-row geometry. Shared card section headers use 32px; keep full-width row and section dividers. Center season and bank headings, keep weekly headings left aligned, and align standings numerical values with their column labels. Do not change sorting, saved terms, bank computations, scores or grading in a presentation pass.

## Phase 4: detail chrome

Football and basketball GameTracker and CFB/NFL/CBB/NBA Matchup Preview use GameDetailHeader and GameDetailTabs. The header retains the existing close control and dismissal logic. Each screen keeps its own data, tab order, selected tab and scroll reset. GameDetailTeamSelector and GameDetailTeamStats share the box-score presentation; missing stat values are displayed as a dash. Detail navigation uses the existing 49px/47px responsive dimensions; internal controls retain 37px/39px and comparison rows 43px. Preserve team logos, player data, shot charts, play-by-play, win probability, scoreboards and overlay boundaries.

## Phase 5: settings and preferences

SettingsRowIcon, SettingsRowCopy and SettingsDetailSummary own the expandable row presentation and preserve native details controls. Profile, notifications, favorites, league rules, password and Bowl Challenge tiebreaker share the row alignment. Use canonical 58px standard rows, 49px league rows, 40px favorite rows and a fixed icon slot. Favorite team rows reserve a logo slot even when the logo is missing. Preserve the selected and default league, favorites, account actions, notification subscriptions and existing private visibility toggle behavior.

## Phase 6: final regression guardrails

The main tab bar and its sticky league offset share the same 45px token. Date centering uses the scroll container's own coordinates and honors reduced motion. Shared dropdowns restore keyboard focus on Escape/selection and support arrows, Home and End. CI renders a synthetic board using the actual global stylesheet order in Chromium at 320, 375, 390 and 430px in both themes; screenshots are uploaded with each run. The fixture checks fixed navigation, equal filter widths, shared heights, horizontal day scrolling and hidden collapsed lists. This is a CSS regression smoke test, not an authenticated end-to-end test or physical iOS visual audit.
