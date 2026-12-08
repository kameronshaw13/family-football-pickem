import type { ReactNode } from "react";
import { Star } from "lucide-react";

/** Shared header shell. Feature-specific status, actions and live placement
 * remain explicit, so selection and market behavior stay in their own views. */
export default function BoardMatchupHeader({ status, neutral, actions, className = "", situation }: {
  status: ReactNode;
  neutral?: boolean;
  actions: ReactNode;
  className?: string;
  situation?: ReactNode;
}) {
  return <div className={`game-head compact-game-head ${className}`.trim()}>
    <div className="game-time-group">{status}{neutral && <span className="game-neutral-site">Neutral</span>}</div>
    {actions}
    {situation}
  </div>;
}

export function BoardPreviewButton({ tracking = false, disabled, onClick, className = "game-tracker-trigger" }: {
  tracking?: boolean; disabled?: boolean; onClick: () => void; className?: string;
}) {
  return <button type="button" className={`matchup-preview-trigger ${className}`.trim()} disabled={disabled} onClick={onClick}>
    <span>{tracking ? "GameTracker" : "Matchup Preview"}</span>
  </button>;
}

export function BoardFavoriteButton({ favorite, locked, onClick }: {
  favorite: boolean; locked?: boolean; onClick: () => void;
}) {
  return <button type="button" className={`board-favorite-trigger${favorite ? " active" : ""}`}
    aria-label={locked ? "Favorite team game" : favorite ? "Remove game from favorites" : "Add game to favorites"}
    aria-pressed={favorite} disabled={locked} onClick={onClick}>
    <Star size={18} strokeWidth={2} fill={favorite ? "#D4A72C" : "none"} aria-hidden="true" />
  </button>;
}
