import type { ReactNode } from "react";

/** One presentation contract, with legacy layout hooks preserved for the
 * editable card, read-only league card and clickable weekly-result row. */
export default function PickCardRow({ gameId, logo, title, market, meta, actions, variant = "mine", onOpen, openLabel }: {
  gameId: string;
  logo: ReactNode;
  title: ReactNode;
  market: ReactNode;
  meta?: ReactNode;
  actions: ReactNode;
  variant?: "mine" | "league" | "bank";
  onOpen?: () => void;
  openLabel?: string;
}) {
  const titleContent = <>{title}<span className="pick-title-market">{market}</span></>;
  if (variant === "league") return <div className="visible-pick" data-game-id={gameId}>
    {logo}<div className="visible-pick-copy"><strong>{titleContent}</strong>{meta && <p>{meta}</p>}</div>
    <div className="visible-pick-actions">{actions}</div>
  </div>;
  if (variant === "bank") return <div className="bank-game-result" data-game-id={gameId}
    role={onOpen ? "button" : undefined} tabIndex={onOpen ? 0 : undefined} aria-label={openLabel}
    onClick={onOpen} onKeyDown={event => { if (onOpen && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); onOpen(); } }}>
    {logo}<div><strong className="bank-game-pick-title">{titleContent}</strong>{meta && <p>{meta}</p>}</div>{actions}
  </div>;
  return <div className="pick-card" data-game-id={gameId}>
    <div className="pick-top">
      {logo}<div className="pick-copy"><p className="pick-title">{titleContent}</p>{meta && <p className="pick-meta">{meta}</p>}</div>
      <div className="pick-row-actions">{actions}</div>
    </div>
  </div>;
}
