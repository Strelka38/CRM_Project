import type { PointerEvent as ReactPointerEvent } from "react";
import { cn } from "@/lib/cn";
import {
  isRosterDutyMark,
  isRosterPersonSlotLocked,
  isRosterZoneMark,
  rosterBarLabel,
  rosterItemPast,
  ROSTER_KIND_LABELS,
  type RosterItem,
} from "@/lib/roster";
import type { Density, DragState, RosterSeg } from "./types";

/** Полосы сроста: заголовки мероприятий и слоты с ручками растяжения. */
export function RosterLanes({
  segs,
  lanes,
  rowH,
  colCount,
  tt,
  barFont,
  zoomMotion,
  drag,
  dropHint,
  selectedSlotId,
  onOpenQuote,
  onOpenEntry,
  onSelectSlot,
  onUnassign,
  onBarPointerDown,
  onHandlePointerDown,
  onPointerMove,
  onPointerUp,
}: {
  segs: RosterSeg[];
  lanes: number;
  rowH: number;
  colCount: number;
  tt: Density;
  barFont: number;
  zoomMotion: boolean;
  drag: DragState | null;
  dropHint: string | null;
  selectedSlotId: string | null;
  onOpenQuote: (quoteId: string) => void;
  onOpenEntry: (entryId: string) => void;
  onSelectSlot: (item: RosterItem) => void;
  onUnassign: (item: RosterItem) => Promise<void>;
  onBarPointerDown: (e: ReactPointerEvent, item: RosterItem) => void;
  onHandlePointerDown: (
    e: ReactPointerEvent,
    item: RosterItem,
    edge: "start" | "end",
  ) => void;
  onPointerMove: (e: ReactPointerEvent) => void;
  onPointerUp: (e: ReactPointerEvent) => Promise<void>;
}) {
  return (
    <div
      className={cn(
        "roster-week-lanes min-h-full",
        zoomMotion && "is-zooming",
        drag && "is-dragging",
      )}
      style={{ minHeight: rowH }}
    >
        <div
          className="absolute inset-x-0 top-0"
          style={{
            height: lanes * (tt.laneHeight + tt.laneGap),
          }}
        >
          {segs.map((seg) => {
            const left = `calc(${(seg.startCol / colCount) * 100}% + 2px)`;
            const width = `calc(${(seg.span / colCount) * 100}% - 4px)`;
            const top = seg.lane * (tt.laneHeight + tt.laneGap);
            const radiusLeft = seg.continuesLeft ? "4px" : "6px";
            const radiusRight = seg.continuesRight ? "4px" : "6px";
            const dragging =
              drag?.mode === "move" && drag.itemId === seg.item.id && drag.moved;
            const dropOver = dropHint === seg.item.id;
            const past = rosterItemPast(seg.item);
            const canResize =
              seg.item.resizable && !seg.item.vacant && !seg.header;
            const selected = selectedSlotId === seg.item.id;
            const dutyMark = isRosterDutyMark(seg.item);
            const zoneMark = isRosterZoneMark(seg.item);
            const softMark = dutyMark || zoneMark;
            const calculated = isRosterPersonSlotLocked(seg.item);
            const slotInteractive = !zoneMark && !calculated;
            if (seg.header) {
              return (
                <div
                  key={`${seg.item.id}-${seg.startCol}`}
                  className={cn(
                    "roster-event-label pointer-events-auto absolute overflow-hidden text-left font-medium",
                    calculated && "is-calculated",
                  )}
                  style={{
                    left,
                    width,
                    top,
                    height: tt.laneHeight,
                    lineHeight: `${tt.laneHeight}px`,
                    fontSize: barFont,
                    borderRadius: `${radiusLeft} ${radiusRight} ${radiusRight} ${radiusLeft}`,
                    ["--roster-col" as string]: seg.startCol,
                  }}
                  title={
                    calculated
                      ? `${seg.item.title} · посчитано, не подтверждено — открыть смету`
                      : seg.item.title
                  }
                  onClick={() => {
                    if (seg.item.quoteId) onOpenQuote(seg.item.quoteId);
                    else if (seg.item.entryId) onOpenEntry(seg.item.entryId);
                  }}
                >
                  <span className="block truncate px-1.5">{seg.item.title}</span>
                </div>
              );
            }
            return (
              <div
                key={`${seg.item.id}-${seg.startCol}`}
                {...(slotInteractive
                  ? { "data-roster-slot": seg.item.id }
                  : {})}
                role="button"
                tabIndex={0}
                aria-label={
                  zoneMark
                    ? `Зона ${seg.item.zoneName || seg.item.role}`
                    : calculated
                      ? `Посчитано: ${seg.item.title} — открыть смету`
                      : dutyMark
                        ? `День ${seg.item.role}`
                        : seg.item.vacant
                          ? `Запрос: ${seg.item.role}`
                          : `Сменить: ${rosterBarLabel(seg.item)}`
                }
                className={cn(
                  "roster-bar pointer-events-auto absolute overflow-hidden text-left font-medium",
                  softMark && "roster-bar-duty-mark",
                  seg.item.vacant && !softMark && "roster-bar-vacant",
                  selected && !softMark && !calculated && "roster-bar-selected",
                  past && "roster-bar-past",
                  dropOver && !softMark && slotInteractive && "roster-bar-drop",
                  dragging && "pointer-events-none opacity-40",
                  (seg.item.vacant || past) && "roster-bar-fixed",
                  calculated && "is-calculated",
                )}
                style={{
                  left,
                  width,
                  top,
                  height: tt.laneHeight,
                  lineHeight: `${tt.laneHeight}px`,
                  fontSize: barFont,
                  background: softMark
                    ? "transparent"
                    : seg.item.vacant
                      ? "var(--panel-muted)"
                      : seg.item.color,
                  color: softMark
                    ? "var(--muted)"
                    : seg.item.vacant
                      ? seg.item.color
                      : "var(--accent-ink)",
                  borderRadius: softMark
                    ? "0"
                    : `${radiusLeft} ${radiusRight} ${radiusRight} ${radiusLeft}`,
                  opacity: dragging ? 0.4 : undefined,
                  touchAction: "none",
                  ["--roster-col" as string]: seg.startCol,
                }}
                title={
                  calculated
                    ? `${seg.item.title} · посчитано — откройте смету для правок`
                    : zoneMark
                      ? `${seg.item.title} · зона ${seg.item.zoneName || seg.item.role}`
                      : dutyMark
                        ? `${seg.item.title} · день ${seg.item.role}`
                        : `${ROSTER_KIND_LABELS[seg.item.kind]} · ${seg.item.title} · ${rosterBarLabel(seg.item)}`
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectSlot(seg.item);
                  }
                }}
                onClick={() => onSelectSlot(seg.item)}
                onPointerDown={(e) => onBarPointerDown(e, seg.item)}
                onPointerMove={onPointerMove}
                onPointerUp={(e) => void onPointerUp(e)}
              >
                {canResize && slotInteractive ? (
                  <span
                    className="roster-handle roster-handle-start"
                    onPointerDown={(e) =>
                      onHandlePointerDown(e, seg.item, "start")
                    }
                    onPointerMove={onPointerMove}
                    onPointerUp={(e) => void onPointerUp(e)}
                  />
                ) : null}
                <span className={cn("block truncate px-1.5", !seg.item.vacant && slotInteractive && "pr-3.5")}>
                  {rosterBarLabel(seg.item)}
                </span>
                {!seg.item.vacant && slotInteractive ? (
                  <button
                    type="button"
                    className="roster-bar-clear"
                    aria-label="Снять сотрудника"
                    title="Снять сотрудника"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      void onUnassign(seg.item);
                    }}
                  >
                    ×
                  </button>
                ) : null}
                {canResize && slotInteractive ? (
                  <span
                    className="roster-handle roster-handle-end"
                    onPointerDown={(e) =>
                      onHandlePointerDown(e, seg.item, "end")
                    }
                    onPointerMove={onPointerMove}
                    onPointerUp={(e) => void onPointerUp(e)}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
  );
}
