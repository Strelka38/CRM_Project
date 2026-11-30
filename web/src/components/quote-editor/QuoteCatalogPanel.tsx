"use client";

import type { ComponentProps, ReactNode, RefObject } from "react";
import { QuoteCatalogSidebar } from "@/components/QuoteCatalogSidebar";
import {
  QuoteCatalogSplit,
  quoteCatalogWidthStyle,
} from "@/components/QuoteCatalogSplit";
import { SideDrawer } from "@/components/ui";

type SidebarProps = Pick<
  ComponentProps<typeof QuoteCatalogSidebar>,
  | "onPickItem"
  | "onPickKit"
  | "eventDate"
  | "durationDays"
  | "zoneName"
  | "currentQtyByItem"
  | "currentQtyByKit"
>;

/** Каталог слева от сметы и колонка сметы справа. */
export function QuoteEstimateLayout({
  splitRef,
  width,
  catalog,
  children,
}: {
  splitRef: RefObject<HTMLDivElement | null>;
  width: number;
  catalog: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      ref={splitRef}
      className="flex min-h-0 flex-1 flex-col gap-2 lg:flex-row lg:items-stretch"
      style={quoteCatalogWidthStyle(width)}
    >
      {catalog}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">{children}</div>
    </div>
  );
}

export function QuoteCatalogPanel({
  inSheet,
  sheetOpen,
  onCloseSheet,
  splitRef,
  width,
  onWidth,
  sidebar,
}: {
  inSheet: boolean;
  sheetOpen: boolean;
  onCloseSheet: () => void;
  splitRef: RefObject<HTMLDivElement | null>;
  width: number;
  onWidth: (next: number) => void;
  sidebar: SidebarProps;
}) {
  // На узком экране каталог колонкой съедает половину первого экрана,
  // и смета уходит под сгиб. Поэтому там он живёт в шите по кнопке.
  if (inSheet) {
    return (
      <SideDrawer
        open={sheetOpen}
        onClose={onCloseSheet}
        labelledBy="quote-catalog-sheet"
      >
        <div className="flex h-full min-h-0 flex-1 flex-col">
          <div className="flex items-center gap-2 border-b border-[var(--line)] px-4 py-3">
            <h2
              id="quote-catalog-sheet"
              className="min-w-0 flex-1 truncate text-title font-medium"
            >
              Каталог
            </h2>
            <button
              type="button"
              onClick={onCloseSheet}
              className="tap-target -mr-1 rounded-md px-3 text-sm text-[var(--accent)]"
            >
              Готово
            </button>
          </div>
          <div className="min-h-0 flex-1">
            <QuoteCatalogSidebar embedded {...sidebar} />
          </div>
        </div>
      </SideDrawer>
    );
  }
  return (
    <>
      <QuoteCatalogSidebar resizable {...sidebar} />
      <QuoteCatalogSplit containerRef={splitRef} width={width} onWidth={onWidth} />
    </>
  );
}
