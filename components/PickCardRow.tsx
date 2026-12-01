import type { ReactNode } from "react";

export default function PickCardRow({ gameId, logo, title, market, meta, actions }: {
  gameId: string;
  logo: ReactNode;
  title: ReactNode;
  market: ReactNode;
  meta?: ReactNode;
  actions: ReactNode;
}) {
  return <div className="pick-card" data-game-id={gameId}>
    <div className="pick-top">
      {logo}
      <div className="pick-copy">
        <p className="pick-title">{title}<span className="pick-title-market">{market}</span></p>
        {meta && <p className="pick-meta">{meta}</p>}
      </div>
      <div className="pick-row-actions">{actions}</div>
    </div>
  </div>;
}
