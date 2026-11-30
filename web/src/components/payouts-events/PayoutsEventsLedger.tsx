"use client";

import Link from "next/link";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Button, EmptyState, useConfirm, useNotify } from "@/components/ui";
import { IconLock, IconPlus } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import {
  CATALOG_OWNER_VALUES,
  OWNER_SHORT,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import { formatDateKey, parseEventDate } from "@/lib/dates";
import { formatMoney } from "@/lib/format";
import {
  dayPhaseLabel,
  eventExtent,
  eventMatchesFirm,
  eventMatchesQuery,
  ledgerDays,
  packLedgerLanes,
  slotMatchesFirm,
  sortLedgerSlots,
  summarizeSlots,
  type LedgerDay,
  type LedgerEvent,
  type LedgerPay,
  type LedgerPerson,
  type LedgerSlot,
  type LedgerSlotRef,
  type LedgerSummary,
  type PayoutEventsLedger,
} from "@/lib/payouts-events";
import {
  assignSlot,
  createSlot,
  fetchLedger,
  patchShift,
  unassignSlot,
  type LedgerMode,
  type ShiftPatch,
} from "./api";
import { NewSlotForm, type NewSlotInput } from "./NewSlotForm";
import { ShiftEditor } from "./ShiftEditor";
import { SlotPicker } from "./SlotPicker";

type PickTarget = {
  key: string;
  ref: LedgerSlotRef;
  title: string;
  subtitle: string;
  mount: boolean;
  specialty: { id: string | null; name: string } | null;
};

type PersonTarget = {
  key: string;
  ref: LedgerSlotRef;
  name: string;
  subtitle: string;
};

type OpenPanel =
  | { quoteId: string; mode: "shift"; slotId: string }
  | { quoteId: string; mode: "pick"; target: PickTarget }
  | { quoteId: string; mode: "person"; target: PersonTarget }
  | { quoteId: string; mode: "new" };

type Bar = {
  key: string;
  slot: LedgerSlot;
  col: number;
  span: number;
  lane: number;
  role: string;
  /** Сумма — только на первом окне назначения, чтобы не читалась дважды. */
  showPay: boolean;
  ref: LedgerSlotRef;
  start: string;
  end: string;
};

type Row = {
  event: LedgerEvent;
  slots: LedgerSlot[];
  bars: Bar[];
  lanes: number;
  extent: { col: number; span: number };
  summary: LedgerSummary;
};

const WEEKDAY = new Intl.DateTimeFormat("ru-RU", { weekday: "short" });
const DAY_MONTH = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short" });

function shortDate(key: string) {
  const date = parseEventDate(key);
  return date ? DAY_MONTH.format(date).replace(".", "") : key;
}

function rangeLabel(start: string, end: string) {
  return start === end ? shortDate(start) : `${shortDate(start)} – ${shortDate(end)}`;
}

function buildRows(
  ledger: PayoutEventsLedger,
  firm: CatalogOwnerValue | "all",
  query: string,
): { days: LedgerDay[]; rows: Row[] } {
  const picked = ledger.events
    .filter((event) => eventMatchesFirm(event, firm) && eventMatchesQuery(event, query))
    .map((event) => ({
      event,
      slots: sortLedgerSlots(event.slots.filter((slot) => slotMatchesFirm(slot, firm))),
    }));
  const days = ledgerDays(
    ledger.ym,
    picked.map(({ event }) => eventExtent(event)),
  );
  const colOf = new Map(days.map((day, index) => [day.key, index]));
  const col = (key: string) => colOf.get(key) ?? 0;
  const rows = picked.map(({ event, slots }) => {
    const groups = slots.map((slot) =>
      slot.windows.map((w) => [col(w.start), col(w.end)] as [number, number]),
    );
    const lanes = packLedgerLanes(groups);
    const bars: Bar[] = slots.flatMap((slot, index) =>
      slot.windows.map((w, windowIndex) => ({
        key: `${slot.id}:${w.mountDuty ?? "event"}`,
        slot,
        col: col(w.start),
        span: col(w.end) - col(w.start) + 1,
        lane: lanes[index] ?? 0,
        role: slot.kind === "MOUNT" ? w.role : slot.specialtyName || w.role,
        showPay: windowIndex === 0,
        ref: w.ref,
        start: w.start,
        end: w.end,
      })),
    );
    const extent = eventExtent(event);
    return {
      event,
      slots,
      bars,
      lanes: lanes.length ? Math.max(...lanes) + 1 : 0,
      extent: { col: col(extent.start), span: col(extent.end) - col(extent.start) + 1 },
      summary: summarizeSlots(slots),
    };
  });
  return { days, rows };
}

export function PayoutsEventsLedger({
  ym,
  firm,
  query,
  onChanged,
  mode = "pay",
}: {
  ym: string;
  firm: CatalogOwnerValue | "all";
  query: string;
  onChanged: () => void;
  mode?: LedgerMode;
}) {
  const roster = mode === "roster";
  const confirm = useConfirm();
  const notify = useNotify();
  const [ledger, setLedger] = useState<PayoutEventsLedger | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<OpenPanel | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [panelWidth, setPanelWidth] = useState(0);

  async function reload() {
    const result = await fetchLedger(ym, mode);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setLedger(result.data);
    setError("");
  }

  useEffect(() => {
    if (!ym) return;
    let alive = true;
    void fetchLedger(ym, mode).then((result) => {
      if (!alive) return;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setLedger(result.data);
      setOpen(null);
      setError("");
    });
    return () => {
      alive = false;
    };
  }, [ym, mode]);

  const view = useMemo(
    () => (ledger ? buildRows(ledger, firm, query) : null),
    [ledger, firm, query],
  );

  const hasGrid = Boolean(view && view.rows.length > 0);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setPanelWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasGrid]);

  const scrolledYm = useRef("");
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !ledger || scrolledYm.current === ledger.ym) return;
    scrolledYm.current = ledger.ym;
    const today = el.querySelector<HTMLElement>(`[data-day="${formatDateKey(new Date())}"]`);
    const head = el.querySelector<HTMLElement>("[data-ledger-corner]");
    el.scrollLeft = today && head ? Math.max(0, today.offsetLeft - head.offsetWidth - 8) : 0;
  }, [ledger]);

  async function saveShift(slot: LedgerSlot, patch: ShiftPatch) {
    const result = await patchShift(slot.id, patch);
    if (!result.ok) {
      notify({ title: result.error, tone: "danger" });
      return;
    }
    const pay: LedgerPay = result.data.pay;
    setLedger((prev) =>
      prev
        ? {
            ...prev,
            events: prev.events.map((event) => ({
              ...event,
              slots: event.slots.map((s) => (s.id === slot.id ? { ...s, pay } : s)),
            })),
          }
        : prev,
    );
    onChanged();
  }

  async function pick(event: LedgerEvent, target: PickTarget, person: LedgerPerson) {
    if (
      event.past &&
      !(await confirm({
        title: "Мероприятие уже прошло",
        description: `Поставить ${person.name} задним числом?`,
        confirmLabel: "Поставить",
      }))
    ) {
      return;
    }
    setBusy(true);
    try {
      const result = await assignSlot(
        target.ref,
        { kind: person.kind, id: person.id },
        event.past,
        mode,
      );
      if (!result.ok) {
        notify({ title: result.error, tone: "danger" });
        return;
      }
      setOpen(null);
      await reload();
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function unassign(event: LedgerEvent, target: PersonTarget) {
    if (
      !(await confirm({
        title: `Снять ${target.name} со смены?`,
        description: event.past ? "Мероприятие уже прошло." : undefined,
        confirmLabel: "Снять",
        tone: "danger",
      }))
    ) {
      return;
    }
    setBusy(true);
    try {
      const result = await unassignSlot(target.ref, event.past);
      if (!result.ok) {
        notify({ title: result.error, tone: "danger" });
        return;
      }
      setOpen(null);
      await reload();
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function addSlot(event: LedgerEvent, input: NewSlotInput) {
    setBusy(true);
    try {
      const result = await createSlot({ quoteId: event.quoteId, ...input }, mode);
      if (!result.ok) {
        notify({ title: result.error, tone: "danger" });
        return;
      }
      setOpen(null);
      await reload();
      notify({ title: "Слот добавлен", tone: "success" });
    } finally {
      setBusy(false);
    }
  }

  if (error && !ledger) return <p className="text-sm text-[var(--danger)]">{error}</p>;
  if (!ledger || !view) return <p className="text-[var(--muted)]">Загрузка…</p>;

  const totals = view.rows.reduce(
    (acc, row) => ({
      total: acc.total + row.summary.total,
      hidden: acc.hidden + row.summary.hidden,
      vacant: acc.vacant + row.summary.vacant,
    }),
    { total: 0, hidden: 0, vacant: 0 },
  );
  const scopeFirms = ledger.scopeOwners ?? [...CATALOG_OWNER_VALUES];
  const template = view.days
    .map((day) => (day.busy ? "var(--pe-day)" : "var(--pe-day-narrow)"))
    .join(" ");
  const todayKey = formatDateKey(new Date());

  return (
    <div>
      <div
        className={cn(
          "mb-3 grid gap-2",
          roster ? "grid-cols-2 md:max-w-sm" : "grid-cols-3 md:max-w-2xl",
        )}
      >
        {roster ? null : <Stat label="Зарплаты" value={formatMoney(totals.total)} accent />}
        <Stat label="Мероприятий" value={String(view.rows.length)} />
        <Stat label="Вакансий" value={String(totals.vacant)} accent={roster && totals.vacant > 0} />
      </div>
      <p className="mb-3 text-xs text-[var(--muted)]">
        {roster
          ? "Пунктир — вакансия: нажмите, чтобы поставить человека. Нажмите на человека, чтобы снять. Посчитанные сметы — только просмотр."
          : ledger.fullAccess
          ? "Нажмите на человека, чтобы внести суммы смены. Пунктир — вакансия."
          : scopeFirms.length > 0
            ? `Суммы видны и правятся только у сотрудников ${scopeFirms
                .map((owner) => OWNER_SHORT[owner])
                .join(", ")}. Остальные — без сумм.`
            : "У вас в карточке нет фирмы — суммы смен скрыты."}
        {!roster && totals.hidden > 0 ? ` Скрыто смен: ${totals.hidden}.` : ""}
      </p>
      {error ? <p className="mb-2 text-sm text-[var(--danger)]">{error}</p> : null}

      {view.rows.length === 0 ? (
        <EmptyState title="Нет мероприятий за этот месяц" />
      ) : (
        <div
          ref={scrollRef}
          className="relative max-h-[max(26rem,calc(100dvh-15rem))] overflow-auto overscroll-x-contain rounded-xl border border-[var(--line)] [--pe-day-narrow:1.75rem] [--pe-day:7.5rem] [--pe-ev:8.75rem] md:[--pe-day:9.5rem] md:[--pe-ev:15rem]"
        >
          <div className="relative w-max min-w-full">
            <div className="sticky top-0 z-30 flex border-b border-[var(--line)] bg-[var(--table-head)]">
              <div
                data-ledger-corner
                className="sticky left-0 z-10 flex w-[var(--pe-ev)] shrink-0 items-end border-r border-[var(--line)] bg-[var(--table-head)] px-3 py-1.5"
              >
                <span className="ui-label">Мероприятие</span>
              </div>
              <div className="grid shrink-0" style={{ gridTemplateColumns: template }}>
                {view.days.map((day) => (
                  <DayHead key={day.key} day={day} today={day.key === todayKey} />
                ))}
              </div>
            </div>

            <div
              aria-hidden
              className="pointer-events-none absolute bottom-0 top-0 grid"
              style={{ left: "var(--pe-ev)", gridTemplateColumns: template }}
            >
              {view.days.map((day) => {
                const date = parseEventDate(day.key);
                const weekend = date ? date.getDay() === 0 || date.getDay() === 6 : false;
                return (
                  <div
                    key={day.key}
                    className={cn(
                      "border-l border-[var(--line)]",
                      day.key === todayKey
                        ? "bg-[color-mix(in_srgb,var(--accent)_6%,transparent)]"
                        : weekend && "bg-[color-mix(in_srgb,var(--ink)_2.5%,transparent)]",
                    )}
                  />
                );
              })}
            </div>

            {view.rows.map((row) => (
              <EventRow
                key={row.event.quoteId}
                row={row}
                template={template}
                days={view.days}
                canAssign={
                  ledger.canAssign && !(roster && row.event.lifecycle === "CALCULATED")
                }
                roster={roster}
                open={open?.quoteId === row.event.quoteId ? open : null}
                onOpen={setOpen}
                panelWidth={panelWidth}
                panel={
                  open?.quoteId === row.event.quoteId ? (
                    <Panel
                      open={open}
                      row={row}
                      ledger={ledger}
                      firm={firm}
                      busy={busy}
                      onClose={() => setOpen(null)}
                      onSaveShift={saveShift}
                      onPick={(target, person) => void pick(row.event, target, person)}
                      onUnassign={(target) => void unassign(row.event, target)}
                      onAddSlot={(input) => void addSlot(row.event, input)}
                    />
                  ) : null
                }
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-[var(--line)] px-3 py-2">
      <p className="ui-label">{label}</p>
      <p className={cn("mt-1 text-lg tabular-nums", accent && "text-[var(--accent-deep)]")}>{value}</p>
    </div>
  );
}

function DayHead({ day, today }: { day: LedgerDay; today: boolean }) {
  const date = parseEventDate(day.key);
  const num = date?.getDate() ?? "";
  if (!day.busy) {
    return (
      <div
        data-day={day.key}
        className={cn(
          "border-l border-[var(--line)] py-1.5 text-center text-caption tabular-nums",
          today ? "text-[var(--accent-text)]" : "text-[var(--muted)]",
        )}
        title={date ? DAY_MONTH.format(date) : day.key}
      >
        {num}
      </div>
    );
  }
  return (
    <div
      data-day={day.key}
      className={cn(
        "flex items-baseline gap-1.5 border-l border-[var(--line)] px-2 py-1.5 text-sm tabular-nums",
        today ? "text-[var(--accent-text)]" : day.inMonth ? "text-[var(--ink)]" : "text-[var(--muted)]",
      )}
    >
      <span className="font-medium">{day.inMonth ? num : shortDate(day.key)}</span>
      <span className="text-caption text-[var(--muted)]">{date ? WEEKDAY.format(date) : ""}</span>
    </div>
  );
}

function EventRow({
  row,
  template,
  days,
  canAssign,
  roster,
  open,
  onOpen,
  panel,
  panelWidth,
}: {
  row: Row;
  template: string;
  days: LedgerDay[];
  canAssign: boolean;
  roster: boolean;
  open: OpenPanel | null;
  onOpen: (panel: OpenPanel | null) => void;
  panel: ReactNode;
  panelWidth: number;
}) {
  const { event, summary } = row;
  const tone = { "--ev": event.color || "var(--hairline-strong)" } as CSSProperties;
  const extentDays = days.slice(row.extent.col, row.extent.col + row.extent.span);

  function openPick(target: PickTarget) {
    if (!canAssign) return;
    onOpen(
      open?.mode === "pick" && open.target.key === target.key
        ? null
        : { quoteId: event.quoteId, mode: "pick", target },
    );
  }

  return (
    <div className="relative border-b border-[var(--line)]" style={tone}>
      <div className="flex">
        <div className="sticky left-0 z-20 flex w-[var(--pe-ev)] shrink-0 flex-col border-r border-l-[3px] border-r-[var(--line)] border-l-[var(--ev)] bg-[var(--bg)] py-2 pl-2.5 pr-2">
          <p className="line-clamp-2 text-sm font-medium leading-snug" title={event.title}>
            {event.title}
          </p>
          <p className="mt-0.5 truncate text-xs tabular-nums text-[var(--muted)]">
            {event.date || shortDate(event.eventStart)}
            <span className="hidden md:inline"> · №{event.proposalNumber}</span>
          </p>
          {roster ? (
            event.lifecycle === "CALCULATED" ? (
              <p className="mt-1 text-xs text-[var(--muted)]">посчитано, не подтверждено</p>
            ) : null
          ) : (
          <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2 text-sm tabular-nums">
            {formatMoney(summary.total)}
            {summary.hidden > 0 ? (
              <span
                className="inline-flex items-center gap-0.5 text-xs text-[var(--muted)]"
                title="Смены других фирм — суммы скрыты"
              >
                <IconLock size={12} />
                {summary.hidden}
              </span>
            ) : null}
          </p>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <Link
              href={
                roster
                  ? `/quotes/${event.quoteId}?tab=team`
                  : `/calculations/${event.quoteId}?tab=staff#event-staff`
              }
              className="text-[var(--accent)]"
            >
              {roster ? "команда" : "в смету"}
            </Link>
            {canAssign ? (
              <button
                type="button"
                className={cn(
                  "inline-flex items-center gap-0.5 hover:text-[var(--ink)]",
                  open?.mode === "new" ? "text-[var(--ink)]" : "text-[var(--muted)]",
                )}
                onClick={() =>
                  onOpen(open?.mode === "new" ? null : { quoteId: event.quoteId, mode: "new" })
                }
              >
                <IconPlus size={12} />
                слот
              </button>
            ) : null}
          </div>
        </div>

        <div
          className="grid shrink-0 gap-y-1 py-1.5"
          style={{
            gridTemplateColumns: template,
            gridTemplateRows: `1.375rem repeat(${row.lanes}, 2.5rem)`,
          }}
        >
          <div
            aria-hidden
            className="mx-0.5 -my-0.5 rounded-lg border border-[var(--ev)] bg-[color-mix(in_srgb,var(--ev)_7%,transparent)]"
            style={{
              gridColumn: `${row.extent.col + 1} / span ${row.extent.span}`,
              gridRow: `1 / span ${row.lanes + 1}`,
            }}
          />
          {extentDays.map((day, index) => {
            const label = dayPhaseLabel(event, day.key);
            const duties = event.openDuties.filter((duty) => duty.start === day.key);
            return (
              <div
                key={day.key}
                className="flex min-w-0 items-center gap-1 px-2 text-caption text-[var(--muted)]"
                style={{ gridColumn: row.extent.col + index + 1, gridRow: 1 }}
              >
                <span className="min-w-0 truncate">{label}</span>
                {canAssign
                  ? duties.map((duty) => {
                      const key = `${event.quoteId}:open:${duty.duty}`;
                      const word = duty.duty === "mount" ? "монтаж" : "демонтаж";
                      return (
                        <button
                          key={duty.duty}
                          type="button"
                          className={cn(
                            "-my-1 shrink-0 rounded p-0.5 hover:bg-[var(--header-hover)] hover:text-[var(--ink)]",
                            open?.mode === "pick" && open.target.key === key && "text-[var(--accent)]",
                          )}
                          title={`Поставить монтажника на ${word}`}
                          aria-label={`Поставить монтажника на ${word}`}
                          onClick={() =>
                            openPick({
                              key,
                              ref: duty.ref,
                              title: `Монтажник на ${word}`,
                              subtitle: `${event.title} · ${rangeLabel(duty.start, duty.end)}`,
                              mount: true,
                              specialty: null,
                            })
                          }
                        >
                          <IconPlus size={12} />
                        </button>
                      );
                    })
                  : null}
              </div>
            );
          })}
          {row.bars.map((bar) => (
            <SlotBar
              key={bar.key}
              bar={bar}
              canAssign={canAssign}
              roster={roster}
              active={
                (open?.mode === "shift" && open.slotId === bar.slot.id) ||
                ((open?.mode === "pick" || open?.mode === "person") &&
                  open.target.key === bar.key)
              }
              onPerson={() =>
                onOpen(
                  open?.mode === "person" && open.target.key === bar.key
                    ? null
                    : {
                        quoteId: event.quoteId,
                        mode: "person",
                        target: {
                          key: bar.key,
                          ref: bar.ref,
                          name: bar.slot.name,
                          subtitle: `${bar.role} · ${rangeLabel(bar.start, bar.end)}`,
                        },
                      },
                )
              }
              onShift={() =>
                onOpen(
                  open?.mode === "shift" && open.slotId === bar.slot.id
                    ? null
                    : { quoteId: event.quoteId, mode: "shift", slotId: bar.slot.id },
                )
              }
              onPick={() =>
                openPick({
                  key: bar.key,
                  ref: bar.ref,
                  title: `Вакансия · ${bar.role}`,
                  subtitle: `${event.title} · ${rangeLabel(bar.start, bar.end)}`,
                  mount: bar.slot.kind === "MOUNT",
                  specialty:
                    bar.slot.kind === "MOUNT"
                      ? null
                      : { id: bar.slot.specialtyId, name: bar.slot.specialtyName },
                })
              }
            />
          ))}
        </div>
      </div>
      {panel ? (
        <div
          className="sticky left-0 z-10 border-t border-[var(--line)] bg-[var(--panel)] px-3 py-3 md:px-4"
          style={{ width: panelWidth || undefined }}
        >
          {panel}
        </div>
      ) : null}
    </div>
  );
}

function SlotBar({
  bar,
  canAssign,
  roster,
  active,
  onShift,
  onPick,
  onPerson,
}: {
  bar: Bar;
  canAssign: boolean;
  roster: boolean;
  active: boolean;
  onShift: () => void;
  onPick: () => void;
  onPerson: () => void;
}) {
  const { slot } = bar;
  const place = { gridColumn: `${bar.col + 1} / span ${bar.span}`, gridRow: bar.lane + 2 };
  const firm = slot.owners.map((owner) => OWNER_SHORT[owner]).join(" ");
  const base =
    "relative z-[1] mx-1 flex min-w-0 flex-col justify-center rounded-md border px-2 text-left";

  if (slot.vacant) {
    const body = (
      <>
        <span className="flex min-w-0 items-center gap-1 text-dense text-[var(--muted)]">
          {canAssign ? <IconPlus size={12} className="shrink-0" /> : null}
          <span className="truncate">вакансия</span>
        </span>
        <span className="flex min-w-0 justify-between gap-1.5 text-caption text-[var(--muted)]">
          <span className="truncate">{bar.role}</span>
          {firm ? <span className="shrink-0">{firm}</span> : null}
        </span>
      </>
    );
    if (!canAssign) {
      return (
        <div className={cn(base, "border-dashed border-[var(--line)]")} style={place}>
          {body}
        </div>
      );
    }
    return (
      <button
        type="button"
        className={cn(
          base,
          "border-dashed hover:border-[var(--muted)]",
          active ? "border-[var(--accent)] bg-[var(--selected)]" : "border-[var(--hairline-strong)]",
        )}
        style={place}
        onClick={onPick}
        aria-expanded={active}
      >
        {body}
      </button>
    );
  }

  const name = (
    <span className="truncate text-dense text-[var(--ink)]">
      {slot.name}
      {slot.freelancer ? <span className="text-[var(--muted)]"> · ф</span> : null}
    </span>
  );

  if (roster) {
    const body = (
      <>
        {name}
        <span className="flex min-w-0 justify-between gap-1.5 text-caption text-[var(--muted)]">
          <span className="truncate">{bar.role}</span>
          {firm ? <span className="shrink-0">{firm}</span> : null}
        </span>
      </>
    );
    if (!canAssign) {
      return (
        <div className={cn(base, "border-[var(--line)] bg-[var(--panel)]")} style={place}>
          {body}
        </div>
      );
    }
    return (
      <button
        type="button"
        className={cn(
          base,
          active
            ? "border-[var(--accent)] bg-[var(--selected)]"
            : "border-[var(--line)] bg-[var(--panel)] hover:border-[var(--hairline-strong)]",
        )}
        style={place}
        onClick={onPerson}
        aria-expanded={active}
        title={`${slot.name} · ${slot.specialtyName}${firm ? ` · ${firm}` : ""}`}
      >
        {body}
      </button>
    );
  }

  if (!slot.pay) {
    return (
      <div
        className={cn(base, "border-[var(--line)] bg-[var(--bg)]")}
        style={place}
        title={`${slot.name} · ${firm || "без фирмы"} — сумма другой фирмы скрыта`}
      >
        {name}
        <span className="flex min-w-0 items-center justify-between gap-1.5 text-caption text-[var(--muted)]">
          <span className="truncate">{bar.role}</span>
          {bar.showPay ? <IconLock size={12} className="shrink-0" aria-label="Сумма скрыта" /> : null}
        </span>
      </div>
    );
  }

  return (
    <button
      type="button"
      className={cn(
        base,
        active
          ? "border-[var(--accent)] bg-[var(--selected)]"
          : "border-[var(--line)] bg-[var(--panel)] hover:border-[var(--hairline-strong)]",
      )}
      style={place}
      onClick={onShift}
      aria-expanded={active}
      title={`${slot.name} · ${slot.specialtyName}${firm ? ` · ${firm}` : ""}`}
    >
      {name}
      <span className="flex min-w-0 items-baseline justify-between gap-1.5 text-caption text-[var(--muted)]">
        <span className="truncate">{bar.role}</span>
        {bar.showPay ? (
          <span
            className={cn(
              "shrink-0 tabular-nums",
              slot.pay.total > 0 ? "text-[var(--ink)]" : "text-[var(--muted)]",
            )}
          >
            {slot.pay.total > 0 ? formatMoney(slot.pay.total) : "—"}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function Panel({
  open,
  row,
  ledger,
  firm,
  busy,
  onClose,
  onSaveShift,
  onPick,
  onUnassign,
  onAddSlot,
}: {
  open: OpenPanel;
  row: Row;
  ledger: PayoutEventsLedger;
  firm: CatalogOwnerValue | "all";
  busy: boolean;
  onClose: () => void;
  onSaveShift: (slot: LedgerSlot, patch: ShiftPatch) => Promise<void>;
  onPick: (target: PickTarget, person: LedgerPerson) => void;
  onUnassign: (target: PersonTarget) => void;
  onAddSlot: (input: NewSlotInput) => void;
}) {
  if (open.mode === "person") {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{open.target.name}</p>
          <p className="mt-0.5 truncate text-xs text-[var(--muted)]">{open.target.subtitle}</p>
        </div>
        <Button
          type="button"
          variant="danger-ghost"
          size="sm"
          disabled={busy}
          onClick={() => onUnassign(open.target)}
        >
          Снять со смены
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Закрыть
        </Button>
      </div>
    );
  }
  if (open.mode === "shift") {
    const slot = row.event.slots.find((s) => s.id === open.slotId);
    if (!slot?.pay) return null;
    return (
      <ShiftEditor
        key={slot.id}
        event={row.event}
        slot={slot}
        pay={slot.pay}
        busy={false}
        onSave={(patch) => void onSaveShift(slot, patch)}
        onClose={onClose}
      />
    );
  }
  if (open.mode === "pick") {
    return (
      <SlotPicker
        key={open.target.key}
        title={open.target.title}
        subtitle={open.target.subtitle}
        mount={open.target.mount}
        specialty={open.target.specialty}
        people={ledger.people}
        busy={busy}
        onPick={(person) => onPick(open.target, person)}
        onClose={onClose}
      />
    );
  }
  const firms = ledger.scopeOwners ?? [...CATALOG_OWNER_VALUES];
  return (
    <NewSlotForm
      event={row.event}
      specialties={ledger.specialties}
      firms={firms}
      allowUntagged={ledger.scopeOwners === null}
      defaultFirm={firm !== "all" && firms.includes(firm) ? firm : (ledger.scopeOwners?.[0] ?? null)}
      busy={busy}
      onSubmit={onAddSlot}
      onClose={onClose}
    />
  );
}
