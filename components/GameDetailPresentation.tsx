import type { ReactNode } from "react";
import GameDetailClose from "@/components/GameDetailClose";

/** Shared chrome only: each detail screen owns its data, scroll position and dismissal. */
export function GameDetailHeader({ kind, title, onClose }: {
  kind: "tracker" | "preview"; title: ReactNode; onClose: () => void;
}) {
  const tracker = kind === "tracker";
  return <header className={tracker ? "game-tracker-header" : "matchup-preview-header"}>
    <div className={tracker ? "game-detail-title" : "matchup-detail-title"}><strong>{title}</strong></div>
    <GameDetailClose onClose={onClose} label={tracker ? "Close GameTracker" : "Close matchup preview"} />
  </header>;
}

export function GameDetailTabs<T extends string>({ className, label, items, value, onChange, pressed = false }: {
  className: string; label: string; items: ReadonlyArray<readonly [T, string]>;
  value: T; onChange: (value: T) => void; pressed?: boolean;
}) {
  return <nav className={className} aria-label={label}>{items.map(([id, text]) =>
    <button type="button" key={id} className={value === id ? "active" : ""}
      aria-current={!pressed && value === id ? "page" : undefined}
      aria-pressed={pressed ? value === id : undefined} onClick={() => onChange(id)}>{text}</button>
  )}</nav>;
}

type BoxTeam = "away" | "all" | "home";
export function GameDetailTeamSelector({ value, onChange, away, home, label = "Choose box score team" }: {
  value: BoxTeam; onChange: (value: BoxTeam) => void; away: ReactNode; home: ReactNode; label?: string;
}) {
  const choices: ReadonlyArray<readonly [BoxTeam, ReactNode]> = [["away", away], ["all", "Team"], ["home", home]];
  return <div className="game-tracker-box-selector" role="group" aria-label={label}>{choices.map(([id, content]) =>
    <button type="button" key={id} className={value === id ? "active" : ""} aria-pressed={value === id} onClick={() => onChange(id)}>{content}</button>
  )}</div>;
}

export function GameDetailTeamStats({ rows, away, home, label = "Team statistics comparison" }: {
  rows: ReadonlyArray<{ label: string; away: string | number | null; home: string | number | null }>;
  away: string; home: string; label?: string;
}) {
  return <section className="game-tracker-team-stats" aria-label={label}>
    {rows.length ? rows.map(stat => <div className="game-tracker-stat-row" key={stat.label}>
      <strong aria-label={`${away} ${stat.label}: ${stat.away ?? "Unavailable"}`}>{stat.away ?? "—"}</strong>
      <span>{stat.label}</span>
      <strong aria-label={`${home} ${stat.label}: ${stat.home ?? "Unavailable"}`}>{stat.home ?? "—"}</strong>
    </div>) : <p className="game-tracker-empty">Team statistics will appear when available.</p>}
  </section>;
}
