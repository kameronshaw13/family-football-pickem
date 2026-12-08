"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, LoaderCircle } from "lucide-react";
import NumericText from "@/components/NumericText";
import NotificationBadge from "@/components/NotificationBadge";

export type MenuSelectOption = {
  value: string;
  label: string;
  selectedLabel?: string;
  badge?: number;
};

export type MenuSelectSection = {
  label?: string;
  options: MenuSelectOption[];
};

function selectedOption(sections: MenuSelectSection[], value: string) {
  for (const section of sections) {
    const match = section.options.find((option) => option.value === value);
    if (match) return match;
  }
  return undefined;
}

export default function MenuSelect({
  value,
  sections,
  onChange,
  ariaLabel,
  className = "",
  disabled = false,
  loading = false,
  plainText = false
}: {
  value: string;
  sections: MenuSelectSection[];
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
  disabled?: boolean;
  loading?: boolean;
  plainText?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selected = useMemo(() => selectedOption(sections, value), [sections, value]);
  const selectedText = selected?.selectedLabel || selected?.label || value;
  const labelContent = (text: string) => plainText ? <span className="plain-select-text">{text}</span> : <NumericText text={text} />;

  useEffect(() => {
    if (!open) return;

    function closeOnOutsideTouch(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (rootRef.current?.contains(document.activeElement)) {
        event.preventDefault();
        triggerRef.current?.focus({ preventScroll: true });
      }
      setOpen(false);
    }

    document.addEventListener("pointerdown", closeOnOutsideTouch);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideTouch);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  useEffect(() => {
    setOpen(false);
  }, [value]);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  function choose(nextValue: string, restoreFocus: boolean) {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
    onChange(nextValue);
  }

  return <div className={`custom-select ${className} ${open ? "open" : ""} ${disabled ? "disabled" : ""}`} ref={rootRef}>
    <button
      type="button"
      className="custom-select-trigger"
      ref={triggerRef}
      aria-label={ariaLabel}
      aria-haspopup="listbox"
      aria-expanded={open}
      disabled={disabled}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        event.preventDefault();
        setOpen((current) => !current);
      }}
      onClick={(event) => {
        if (event.detail === 0) setOpen((current) => !current);
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        const last = event.key === "ArrowUp";
        setOpen(true);
        requestAnimationFrame(() => {
          const options = rootRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]');
          if (!options?.length) return;
          const target = rootRef.current?.querySelector<HTMLButtonElement>('[role="option"][aria-selected="true"]') || options[last ? options.length - 1 : 0];
          target?.focus();
        });
      }}
    >
      <span className="custom-select-label">{labelContent(selectedText)}<NotificationBadge count={selected?.badge || 0} /></span>
    </button>
    {loading
      ? <LoaderCircle className="custom-select-spinner" size={14} />
      : <ChevronDown className="custom-select-chevron" size={15} />}
    {open && <div className="custom-select-menu" role="listbox" aria-label={ariaLabel} onKeyDown={event => {
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]'));
      if (!options.length) return;
      event.preventDefault();
      const index = options.findIndex(option => option === document.activeElement);
      const next = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1 : event.key === "ArrowDown" ? Math.min(options.length - 1, index + 1) : Math.max(0, index - 1);
      options[next]?.focus();
    }}>
      {sections.map((section, sectionIndex) => <div className="custom-select-section" key={section.label || sectionIndex}>
        {section.label && <span className="custom-select-group-label"><NumericText text={section.label} /></span>}
        {section.options.map((option) => <button
          type="button"
          className={`custom-select-option ${value === option.value ? "selected" : ""}`}
          role="option"
          aria-selected={value === option.value}
          key={option.value}
          onClick={event => choose(option.value, event.detail === 0)}
        >
          <span className="custom-select-label">{labelContent(option.label)}<NotificationBadge count={option.badge || 0} /></span>
        </button>)}
      </div>)}
    </div>}
  </div>;
}
