"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { EditorPane } from "./panes";

const PANE_TAB =
  "relative -mb-px shrink-0 rounded-t-md border border-b-0 px-2 py-1 text-xs whitespace-nowrap transition-colors md:rounded-t-lg md:px-3 md:py-2 md:text-sm";

export function QuoteEditorHeader({
  isManager,
  proposalNumber,
  eventName,
  onProposalNumberChange,
  onEventNameChange,
  onBack,
  backLabel,
  saving,
  savedAt,
  error,
  importUnmatched,
  tabs,
  activePane,
  onSelectPane,
  actions,
}: {
  isManager: boolean;
  proposalNumber: string;
  eventName: string;
  onProposalNumberChange: (value: string) => void;
  onEventNameChange: (value: string) => void;
  onBack: () => void;
  backLabel: string;
  saving: boolean;
  savedAt: string | null;
  error: string;
  importUnmatched: number | null;
  tabs: ReadonlyArray<readonly [EditorPane, string]>;
  activePane: EditorPane;
  onSelectPane: (pane: EditorPane) => void;
  actions: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <button
          type="button"
          onClick={onBack}
          className="shrink-0 text-sm text-[var(--muted)] hover:text-[var(--accent-deep)]"
        >
          ← {backLabel}
        </button>
        <label className="flex shrink-0 items-center gap-1 text-sm">
          <span className="shrink-0 text-[var(--muted)]">№</span>
          <input
            className="field quote-chrome-field quote-chrome-num px-1 text-center tabular-nums"
            value={proposalNumber}
            aria-label="Номер КП"
            disabled={!isManager}
            onChange={(e) => onProposalNumberChange(e.target.value)}
          />
        </label>
        <p
          className={cn(
            "ml-auto shrink-0 text-caption text-[var(--muted)]",
            !saving && !error && !importUnmatched && "hidden md:block",
          )}
        >
          {saving
            ? "Сохранение…"
            : savedAt
              ? `Сохранено ${savedAt}`
              : "Автосохранение"}
          {error ? ` · ${error}` : ""}
          {importUnmatched
            ? ` · импорт: ${importUnmatched} ${
                importUnmatched === 1 ? "позиция не найдена" : "позиций не найдены"
              } в каталоге, оставлены как свободные строки`
            : ""}
        </p>
        <input
          className="field quote-chrome-field min-w-0 flex-1 font-medium md:basis-full"
          value={eventName}
          placeholder="Название мероприятия"
          aria-label="Название мероприятия"
          disabled={!isManager}
          onChange={(e) => onEventNameChange(e.target.value)}
        />
      </div>
      <div className="flex flex-col border-b border-[var(--line)] md:flex-row md:items-end md:gap-x-3">
        <div
          className="flex min-w-0 flex-1 flex-nowrap items-end gap-0.5 overflow-x-auto md:gap-1 md:overflow-visible"
          role="tablist"
          aria-label="Разделы карточки сметы"
        >
          {tabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectPane(id)}
              role="tab"
              aria-selected={activePane === id}
              className={cn(
                PANE_TAB,
                activePane === id
                  ? "border-[var(--line)] bg-[var(--panel)] font-semibold text-[var(--ink)] after:absolute after:inset-x-0 after:-bottom-px after:h-px after:bg-[var(--panel)]"
                  : "border-transparent text-[var(--muted)] hover:border-[var(--line)] hover:bg-[var(--panel-muted)] hover:text-[var(--ink)]",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative z-10 flex shrink-0 items-center gap-1 overflow-x-auto py-1 md:gap-1.5 md:py-0 md:pb-1.5">
          {actions}
        </div>
      </div>
    </header>
  );
}
