"use client";

import MenuSelect from "@/components/MenuSelect";
import { conferenceAbbreviation, type CbbConferenceMap } from "@/lib/cbbConferences";

const TIERS = [
  { value: "POWER", label: "Power 5" },
  { value: "MID", label: "Mid-Major" },
  { value: "LOW", label: "Low-Major" },
] as const;

export default function CbbConferenceSelect({ value, onChange, conferences }: {
  value: string;
  onChange: (value: string) => void;
  conferences?: CbbConferenceMap | null;
}) {
  return <MenuSelect
    ariaLabel="Filter college basketball by conference or Top 25"
    className="compact-select context-select"
    value={value}
    sections={[
      { options: [{ value: "ALL", label: "ALL CONF." }, { value: "TOP25", label: "TOP 25" }] },
      ...TIERS.map(tier => ({
        label: tier.label,
        options: [
          { value: tier.value, label: `ALL ${tier.label.toUpperCase()}` },
          ...(conferences?.conferences ?? [])
            .filter(conference => conference.category === tier.value)
            .map(conference => ({ value: conference.value, label: conferenceAbbreviation(conference.label) })),
        ],
      })),
    ]}
    onChange={onChange}
  />;
}
