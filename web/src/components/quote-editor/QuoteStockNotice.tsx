"use client";

import { CollapsibleNotice } from "@/components/ui";
import { positionsLabel } from "./quote-data";
import type { StockIssue } from "./types";

/** Нехватка на складе после сохранения — предупреждение, смета уже сохранена. */
export function QuoteStockNotice({ issues }: { issues: StockIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <CollapsibleNotice
      storageKey="bs-crm-stock-warning"
      title="Не хватает на складе"
      summary={`${issues.length} ${positionsLabel(issues.length)} · можно субаренда`}
      className="rounded-[var(--radius-lg)] border border-warning/40 bg-warning/15 text-sm"
    >
      <ul className="list-disc px-4 pb-3 pl-8 md:px-5 md:pl-9">
        {issues.map((s) => (
          <li key={s.catalogItemId || s.name}>
            {s.name}: не хватает{" "}
            {s.shortfall ?? Math.max(0, s.needed - s.available)} (нужно{" "}
            {s.needed}, свободно {s.available})
          </li>
        ))}
      </ul>
    </CollapsibleNotice>
  );
}
