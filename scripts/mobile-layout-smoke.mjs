/** Real Chromium CSS smoke test using synthetic, non-account markup.
 * Uses actual app stylesheet import order, not an authenticated app session. */
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
const require = createRequire(path.join(process.env.UI_BROWSER_MODULE_ROOT || process.cwd(), "package.json"));
const { chromium } = require("playwright");
const css = [...readFileSync("app/layout.tsx", "utf8").matchAll(/import\s+["']\.\/([^"']+\.css)["']/g)].map(m => readFileSync("app/" + m[1], "utf8"));
assert.ok(css.length > 0);
const output = process.env.UI_BROWSER_OUTPUT || "mobile-layout-artifacts";
mkdirSync(output, { recursive: true });
const menu = (cls, text) => '<div class="custom-select compact-select ' + cls + '"><button class="custom-select-trigger"><span class="custom-select-label">' + text + '</span></button></div>';
const cards = Array.from({ length: 12 }, () => '<article class="game-card matchup-card"><div class="game-head compact-game-head"><div class="game-time-group"><span class="game-time">7:00 PM</span></div><div class="matchup-preview-actions"><button class="matchup-preview-trigger game-tracker-trigger">Matchup Preview</button></div></div><div class="stacked-matchup"><button class="team-row away-row"><span>A</span><span class="team-name">Away Team</span><span class="team-spread">-3.5</span></button><button class="team-row home-row"><span>H</span><span class="team-name">Home Team</span><span class="team-spread">+3.5</span></button></div></article>').join("");
const fixture = '<div class="app-shell"><header class="scoreboard-header"><div class="scoreboard-main">Just Cover</div></header><main class="container"><section class="panel picks-panel board-view"><div class="section-tabs"><button class="active">Pick Board</button><button>Side Bets</button></div><div class="picks-top-controls board-sticky-controls"><div class="view-select-row board-filter-row">' + menu("status-select", "All Games") + menu("league-select", "CFB") + menu("context-select", "All Conf.") + '</div><div class="board-day-selector">' + Array.from({length:7}, (_,i) => '<button' + (i===3?' class="active"':'') + '><span>Dec ' + (i+5) + '</span></button>').join("") + '</div></div><div class="pick-board-content-surface"><div class="game-days board-league-days"><section class="game-day-group board-league-group"><button class="game-day-marker board-league-header" aria-expanded="true"><b>CFB</b><strong>College Football</strong></button><div class="game-list">' + cards + '</div></section></div></div></section></main><nav class="primary-nav"><div class="primary-nav-inner">' + ["Picks","My Card","Standings","Settings"].map(t=>'<button>'+t+'</button>').join("") + '</div></nav></div>';
const browser = await chromium.launch({headless:true});
try {
  for (const width of [320, 375, 390, 430]) {
    for (const theme of ["light", "dark"]) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
      try {
        await page.setContent('<!doctype html><html data-theme="'+theme+'"><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><style>:root{--font-roboto-slab:Georgia}</style></head><body>'+fixture+'</body></html>');
        for (const content of css) await page.addStyleTag({content});
        const before = await page.evaluate(() => {
          const nav = document.querySelector(".primary-nav");
          const cols = [...document.querySelectorAll(".board-filter-row > .custom-select")].map(e=>e.getBoundingClientRect().width);
          const tabs = document.querySelector(".section-tabs");
          const league = document.querySelector(".board-league-header");
          const day = document.querySelector(".board-day-selector");
          const list = document.querySelector(".board-league-group > .game-list");
          const first = list.querySelector(".matchup-card");
          const second = first.nextElementSibling;
          const header = first.querySelector(".game-head");
          const teams = first.querySelector(".stacked-matchup");
          const cardRect = first.getBoundingClientRect();
          const listRect = list.getBoundingClientRect();
          const floating = { gap: second.getBoundingClientRect().top - cardRect.bottom, inset: cardRect.left - listRect.left, radius: getComputedStyle(first).borderRadius, shadow: getComputedStyle(first).boxShadow, headerSurface: getComputedStyle(header).backgroundColor, listSurface: getComputedStyle(list).backgroundColor, teamSurface: getComputedStyle(teams).backgroundColor };
          return {floating,viewportBottom:document.documentElement.clientHeight,innerHeight:window.innerHeight,visualScale:window.visualViewport?.scale,viewportWidth:document.documentElement.clientWidth,navBottom:nav.getBoundingClientRect().bottom,navPosition:getComputedStyle(nav).position,cols,tabHeight:tabs.getBoundingClientRect().height,leagueHeight:league.getBoundingClientRect().height,dayScrollable:day.scrollWidth>day.clientWidth,dayPosition:getComputedStyle(day).position};
        });
        await page.screenshot({path:path.join(output,"board-"+width+"-"+theme+".png")});
        assert.equal(before.navPosition,"fixed");
        assert.ok(Math.abs(before.navBottom-before.viewportBottom)<=1, JSON.stringify(before));
        assert.ok(Math.max(...before.cols)-Math.min(...before.cols)<=1, JSON.stringify(before));
        assert.ok(before.cols.every(v=>v>0), JSON.stringify(before));
        assert.equal(before.tabHeight,45);
        assert.equal(before.leagueHeight,48);
        assert.equal(before.dayScrollable,true);
        assert.equal(before.floating.gap,8,JSON.stringify(before.floating));
        assert.equal(before.floating.inset,8,JSON.stringify(before.floating));
        assert.equal(before.floating.radius,"0px");
        assert.equal(before.floating.shadow,"none");
        assert.equal(before.floating.headerSurface,before.floating.listSurface);
        assert.notEqual(before.floating.teamSurface,before.floating.listSurface);
        assert.notEqual(before.dayPosition,"sticky");
        await page.evaluate(()=>window.scrollTo(0,500));
        const after = await page.evaluate(() => ({ bottom:document.querySelector(".primary-nav").getBoundingClientRect().bottom, viewportBottom:document.documentElement.clientHeight }));
        assert.ok(Math.abs(after.bottom-after.viewportBottom)<=1, JSON.stringify(after));
        await page.locator(".board-league-group > .game-list").evaluate(e=>{e.hidden=true;});
        assert.equal(await page.locator(".board-league-group > .game-list").isVisible(),false);
        console.log("PASS board CSS fixture", width, theme);
      } finally { await page.close(); }
    }
  }
} finally { await browser.close(); }
