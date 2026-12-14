"use client";

import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { lifecycleLabel } from "@/components/ui";

export type StockInfo = {
  catalogItemId: string;
  name: string;
  stockQty: number;
  reserved: number;
  available: number;
  unlimited: boolean;
  reservations: Array<{
    source?: "quote" | "rental";
    quoteId: string;
    proposalNumber: string;
    eventName: string;
    client: string;
    date: string;
    lifecycle: string;
    qty: number;
  }>;
};

const LIFE: Record<string, string> = {
  RENTAL: "Аренда",
};

const POPOVER_MARGIN = 8;
const POPOVER_GAP = 4;

export type StockRect = {
  top: number;
  left: number;
  width: number;
  height: number;
};

export type StockPopoverPlace = {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  height: number;
};

/** Куда поставить поповер RT: по центру ячейки, внутри вьюпорта, над кнопкой если снизу нет места. */
export function placeStockPopover(
  anchor: StockRect,
  viewport: { width: number; height: number },
  natural: { width: number; height: number },
  caps: { maxWidth: number; maxHeight: number },
): StockPopoverPlace {
  const margin = POPOVER_MARGIN;
  const gap = POPOVER_GAP;
  const roomW = Math.max(0, viewport.width - margin * 2);
  const preferred = natural.width > 0 ? natural.width : caps.maxWidth;
  const widthPx = Math.min(preferred, caps.maxWidth, roomW);
  const spaceBelow = viewport.height - (anchor.top + anchor.height) - gap - margin;
  const spaceAbove = anchor.top - gap - margin;
  const openBelow = spaceBelow >= natural.height || spaceBelow >= spaceAbove;
  const available = Math.max(0, openBelow ? spaceBelow : spaceAbove);
  const maxHeightPx = Math.min(caps.maxHeight, available);
  const heightPx = Math.min(Math.max(0, natural.height), maxHeightPx);

  let left = anchor.left + anchor.width / 2 - widthPx / 2;
  const maxLeft = viewport.width - margin - widthPx;
  left = Math.min(Math.max(margin, left), Math.max(margin, maxLeft));

  let top = openBelow
    ? anchor.top + anchor.height + gap
    : anchor.top - gap - heightPx;
  if (top < margin) top = margin;
  if (heightPx > 0 && top + heightPx > viewport.height - margin) {
    top = Math.max(margin, viewport.height - margin - heightPx);
  }

  const placed: StockPopoverPlace = {
    top: Math.round(top),
    left: Math.round(left),
    width: Math.min(Math.round(widthPx), Math.floor(roomW)),
    maxHeight: Math.floor(maxHeightPx),
    height: Math.floor(heightPx),
  };
  if (placed.left < margin) placed.left = margin;
  if (placed.top < margin) placed.top = margin;
  if (placed.left + placed.width > viewport.width - margin) {
    placed.left = Math.max(margin, Math.floor(viewport.width - margin - placed.width));
  }
  if (placed.height > 0 && placed.top + placed.height > viewport.height - margin) {
    placed.top = Math.max(margin, Math.floor(viewport.height - margin - placed.height));
  }
  return placed;
}

export function stockAnchorHidden(anchor: StockRect, frames: StockRect[]) {
  if (anchor.width <= 0 || anchor.height <= 0) return true;
  const aRight = anchor.left + anchor.width;
  const aBottom = anchor.top + anchor.height;
  const slop = 2;
  return frames.some((frame) => {
    const fRight = frame.left + frame.width;
    const fBottom = frame.top + frame.height;
    return (
      aBottom <= frame.top - slop ||
      anchor.top >= fBottom + slop ||
      aRight <= frame.left - slop ||
      anchor.left >= fRight + slop
    );
  });
}

function clipFrames(anchor: HTMLElement): StockRect[] {
  const frames: StockRect[] = [
    { top: 0, left: 0, width: window.innerWidth, height: window.innerHeight },
  ];
  let node = anchor.parentElement;
  while (node) {
    const style = getComputedStyle(node);
    if (style.overflowX !== "visible" || style.overflowY !== "visible") {
      const rect = node.getBoundingClientRect();
      frames.push({ top: rect.top, left: rect.left, width: rect.width, height: rect.height });
    }
    node = node.parentElement;
  }
  return frames;
}

function rootPx() {
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

export function StockMarks({
  needed,
  info,
}: {
  needed: number;
  info: StockInfo | null | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<StockPopoverPlace | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const tipId = useId();
  const canOpen = Boolean(info && !info.unlimited);
  if (!canOpen && open) setOpen(false);
  const popKey = canOpen && info
    ? `${info.name}\0${info.stockQty}\0${info.reserved}\0${info.available}\0${info.reservations
        .map((r) => `${r.quoteId}:${r.qty}:${r.eventName}`)
        .join("\0")}`
    : "";

  useLayoutEffect(() => {
    if (!open) return;
    const anchor = btnRef.current;
    const pop = panelRef.current;
    if (!anchor || !pop) return;

    function placeMenu() {
      const button = btnRef.current;
      const panel = panelRef.current;
      if (!button || !panel) return;
      const rect = button.getBoundingClientRect();
      const anchorBox = {
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      };
      if (stockAnchorHidden(anchorBox, clipFrames(button))) {
        setOpen(false);
        return;
      }
      const px = rootPx();
      const caps = { maxWidth: 18 * px, maxHeight: 16 * px };
      const roomW = Math.max(0, window.innerWidth - POPOVER_MARGIN * 2);
      const measuredW = panel.getBoundingClientRect().width;
      const width = Math.min(measuredW > 0 ? measuredW : caps.maxWidth, caps.maxWidth, roomW);
      if (Math.abs(panel.getBoundingClientRect().width - width) > 1) {
        panel.style.width = `${Math.round(width)}px`;
      }
      const border = panel.offsetHeight - panel.clientHeight;
      const naturalH = panel.scrollHeight + Math.max(0, border);
      const next = placeStockPopover(
        anchorBox,
        { width: window.innerWidth, height: window.innerHeight },
        { width, height: naturalH },
        caps,
      );
      setPlace((prev) =>
        prev &&
        prev.top === next.top &&
        prev.left === next.left &&
        prev.width === next.width &&
        prev.maxHeight === next.maxHeight
          ? prev
          : next,
      );
    }

    placeMenu();

    function onScroll(event: Event) {
      const node = event.target;
      if (node instanceof Node && panelRef.current?.contains(node)) return;
      placeMenu();
    }

    window.addEventListener("resize", placeMenu);
    window.addEventListener("scroll", onScroll, true);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", placeMenu);
    vv?.addEventListener("scroll", onScroll);
    return () => {
      window.removeEventListener("resize", placeMenu);
      window.removeEventListener("scroll", onScroll, true);
      vv?.removeEventListener("resize", placeMenu);
      vv?.removeEventListener("scroll", onScroll);
    };
  }, [open, popKey]);

  useEffect(() => {
    if (!open) return;
    function onDoc(event: MouseEvent) {
      const target = event.target as Node;
      if (btnRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!info) {
    return (
      <>
        <td data-col="stock-r" className="stock-cell">—</td>
        <td data-col="stock-rt" className="stock-cell">—</td>
        <td data-col="stock-t" className="stock-cell">—</td>
      </>
    );
  }

  if (info.unlimited) {
    return (
      <>
        <td data-col="stock-r" className="stock-cell tabular-nums" title="Нужно в этом КП">
          {needed}
        </td>
        <td data-col="stock-rt" className="stock-cell text-[var(--muted)]" title="Свободно">
          ∞
        </td>
        <td data-col="stock-t" className="stock-cell text-[var(--muted)]" title="Всего на складе">
          ∞
        </td>
      </>
    );
  }

  const tight = needed > info.available;
  const shortfall = tight ? needed - info.available : 0;
  const hasReservations = info.reservations.length > 0;

  return (
    <>
      <td
        data-col="stock-r"
        className={`stock-cell tabular-nums ${tight ? "text-[var(--danger)] font-medium" : ""}`}
        title={
          tight
            ? `R — нужно ${needed}, не хватает ${shortfall}`
            : "R — нужно в этом КП на дату"
        }
      >
        {needed}
        {tight ? (
          <span className="mt-0.5 block text-caption font-normal leading-none">
            не хватает {shortfall}
          </span>
        ) : null}
      </td>
      <td data-col="stock-rt" className="stock-cell p-0">
        <button
          ref={btnRef}
          type="button"
          className={`stock-cell-btn tabular-nums w-full ${
            tight ? "text-[var(--danger)] font-medium" : ""
          } ${hasReservations ? "underline decoration-dotted underline-offset-2" : ""}`}
          title="RT — свободно на дату (не занято другими КП). Нажмите, чтобы увидеть где занято."
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-controls={open ? tipId : undefined}
          onClick={() => setOpen((v) => !v)}
        >
          {info.available}
        </button>
        {open && typeof document !== "undefined"
          ? createPortal(
              <div
                ref={panelRef}
                id={tipId}
                role="dialog"
                aria-label={info.name}
                className="stock-reserve-pop"
                style={
                  place
                    ? {
                        top: place.top,
                        left: place.left,
                        width: place.width,
                        maxHeight: place.maxHeight,
                      }
                    : { visibility: "hidden" }
                }
              >
                <p className="ui-label mb-1.5">{info.name}</p>
                <p className="mb-2 text-xs text-[var(--muted)]">
                  Всего {info.stockQty} · занято {info.reserved} · свободно{" "}
                  {info.available}
                </p>
                {info.reservations.length === 0 ? (
                  <p className="text-xs text-[var(--muted)]">
                    На эту дату другими КП не занято
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {info.reservations.map((r) => (
                      <li
                        key={`${r.source || "quote"}-${r.quoteId}`}
                        className="rounded border border-[var(--line)] px-2 py-1.5 text-xs"
                      >
                        {r.source === "rental" || r.lifecycle === "RENTAL" ? (
                          <span className="font-medium">
                            Аренда · {r.eventName || "оборудование"}
                          </span>
                        ) : (
                          <Link
                            href={`/quotes/${r.quoteId}`}
                            className="font-medium text-[var(--accent)] hover:underline"
                            onClick={() => setOpen(false)}
                          >
                            №{r.proposalNumber}{" "}
                            {r.eventName || r.client || "КП"}
                          </Link>
                        )}
                        <p className="text-[var(--muted)]">
                          {r.date || "—"} · {LIFE[r.lifecycle] || lifecycleLabel(r.lifecycle)} ·{" "}
                          занято {r.qty}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>,
              document.body,
            )
          : null}
      </td>
      <td
        data-col="stock-t"
        className="stock-cell tabular-nums"
        title="T — всего таких приборов на складе"
      >
        {info.stockQty}
      </td>
    </>
  );
}

export function StockHeaderCells() {
  return (
    <>
      <th
        data-col="stock-r"
        data-label="R"
        className="stock-head"
        title="Нужно в этом КП на дату"
      >
        R
      </th>
      <th
        data-col="stock-rt"
        data-label="RT"
        className="stock-head"
        title="Свободно на складе на эту дату"
      >
        RT
      </th>
      <th
        data-col="stock-t"
        data-label="T"
        className="stock-head"
        title="Всего на складе"
      >
        T
      </th>
    </>
  );
}
