"use client";

import { useEffect, useRef } from "react";

const DATE = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/Chicago" });

export default function BoardDaySelector({ days, value, today, onChange, includeAll = false }: {
  days: string[]; value: string; today: string; onChange: (day: string) => void; includeAll?: boolean;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const dayListSignature = days.join("|");
  useEffect(() => {
    const container = scroller.current;
    const selected = container?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!container || !selected) return;
    // Center the selected day on first paint, not only after a transition.
    const left = container.scrollLeft + selected.getBoundingClientRect().left - container.getBoundingClientRect().left - (container.clientWidth - selected.offsetWidth) / 2;
    const initial = container.dataset.dayReady !== "true";
    container.dataset.dayReady = "true";
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    container.scrollTo({ left, behavior: initial || reducedMotion ? "instant" : "smooth" });
  }, [value, dayListSignature, includeAll]);
  if (!days.length) return null;
  return <div className="board-day-selector" role="tablist" ref={scroller} aria-label="Select game day">
    {includeAll && <button type="button" role="tab" aria-selected={value === "ALL"}
      className={value === "ALL" ? "active" : ""} onClick={() => onChange("ALL")}><span>All Days</span></button>}
    {days.map(day => {
      const [year, month, date] = day.split("-").map(Number);
      const dateValue = new Date(Date.UTC(year, month - 1, date, 18));
      const isToday = day === today;
      return <button type="button" role="tab" key={day} aria-selected={value === day}
        aria-label={`${DATE.format(dateValue)}${isToday ? ", today" : ""}`}
        className={value === day ? "active" : ""} onClick={() => onChange(day)}>
        <span>{isToday ? "Today" : DATE.format(dateValue).replace(/,/g, "")}</span>
      </button>;
    })}
  </div>;
}
