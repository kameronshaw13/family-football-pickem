import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

export function SettingsRowCopy({ title, description }: { title: ReactNode; description?: ReactNode }) {
  return <span className="settings-row-copy"><strong>{title}</strong>{description != null && <span>{description}</span>}</span>;
}

export function SettingsRowIcon({ children }: { children: ReactNode }) {
  return <span className="settings-leading-icon" aria-hidden="true">{children}</span>;
}

/** Shared expandable row, keeping native details semantics and existing styling hooks. */
export function SettingsDetailSummary({ icon, title, description }: {
  icon: ReactNode; title: ReactNode; description?: ReactNode;
}) {
  return <summary><SettingsRowIcon>{icon}</SettingsRowIcon><SettingsRowCopy title={title} description={description} />
    <ChevronDown className="settings-detail-chevron" size={17} aria-hidden="true" /></summary>;
}
