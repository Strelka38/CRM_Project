"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { QuoteThread } from "@/components/QuoteThread";
import { SpecPdfPreview } from "@/components/SpecPdfPreview";
import { TIMESHEET_REFRESH_EVENT } from "@/components/TimesheetButton";
import { formatMoney } from "@/lib/format";
import {
  irkutskDayKey,
  sortTimesheet,
  timesheetByLens,
  visibleTimesheet,
  type TimesheetLens,
  type TimesheetOrder,
} from "@/lib/timesheet-list";
import { PageHeader, PeekHeader, SideDrawer } from "@/components/ui";
import { ICON_SIZE, IconMessageCircle } from "@/components/ui/icons";

type MoneyLine = {
  id: string;
  amount: number;
  comment: string;
};

type TimesheetEvent = {
  id: string;
  quoteId: string;
  eventName: string;
  proposalNumber: string;
  date: string;
  dayKey: string;
  createdAt: string;
  place: string;
  client: string;
  time: string;
  brief: string;
  briefChanged: boolean;
  kind: string;
  specialtyName: string;
  employeeNote: string;
  employeeReport: string;
  montageRequest: number;
  payoutWish?: number;
  seen: boolean;
  rental: number;
  rentalComment?: string;
  rentals: MoneyLine[];
  expense: number;
  expenseComment?: string;
  expenses: MoneyLine[];
  locked: boolean;
};

type FreeExpense = {
  id: string;
  amount: number;
  comment: string;
  periodYm: string;
  createdAt: string;
  cancelledAt: string | null;
  cancelComment: string;
};

function freeDayLabel(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Asia/Irkutsk",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

type Sheet = "card" | "rental" | "expense" | "note";

function asFreeExpenses(value: unknown): FreeExpense[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const line = row as {
      id?: unknown;
      amount?: unknown;
      comment?: unknown;
      periodYm?: unknown;
      createdAt?: unknown;
      cancelledAt?: unknown;
      cancelComment?: unknown;
    };
    if (typeof line.id !== "string") return [];
    return [
      {
        id: line.id,
        amount: Number(line.amount) || 0,
        comment: typeof line.comment === "string" ? line.comment : "",
        periodYm: typeof line.periodYm === "string" ? line.periodYm : "",
        createdAt: typeof line.createdAt === "string" ? line.createdAt : "",
        cancelledAt: typeof line.cancelledAt === "string" ? line.cancelledAt : null,
        cancelComment: typeof line.cancelComment === "string" ? line.cancelComment : "",
      },
    ];
  });
}

const ORDER_KEY = "timesheet-order";
const LENS_KEY = "timesheet-lens";

const prefListeners = new Set<() => void>();

function subscribePrefs(onChange: () => void) {
  prefListeners.add(onChange);
  return () => {
    prefListeners.delete(onChange);
  };
}

function writePref(key: string, value: string) {
  window.localStorage.setItem(key, value);
  prefListeners.forEach((listener) => listener());
}

function readOrder(): TimesheetOrder {
  const saved = window.localStorage.getItem(ORDER_KEY);
  return saved === "past" || saved === "new" ? "past" : "soon";
}

function readLens(): TimesheetLens {
  return window.localStorage.getItem(LENS_KEY) === "staff" ? "staff" : "lead";
}

function timesheetTarget(event: { id: string; quoteId: string; kind: string }) {
  if (event.kind === "TASK") return { taskAssigneeId: event.id };
  if (event.kind === "OWNED") return { quoteId: event.quoteId };
  return { assignmentId: event.id };
}

function asLines(value: unknown): MoneyLine[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const line = row as { id?: unknown; amount?: unknown; comment?: unknown };
    if (typeof line.id !== "string") return [];
    return [
      {
        id: line.id,
        amount: Number(line.amount) || 0,
        comment: typeof line.comment === "string" ? line.comment : "",
      },
    ];
  });
}

function asEvent(raw: Partial<TimesheetEvent> & { id: string }): TimesheetEvent {
  return {
    id: raw.id,
    quoteId: raw.quoteId ?? "",
    eventName: raw.eventName ?? "",
    proposalNumber: raw.proposalNumber ?? "",
    date: raw.date ?? "",
    dayKey: raw.dayKey ?? "",
    createdAt: raw.createdAt ?? "",
    place: raw.place ?? "",
    client: raw.client ?? "",
    time: raw.time ?? "",
    brief: raw.brief ?? "",
    briefChanged: Boolean(raw.briefChanged),
    kind: raw.kind ?? "",
    specialtyName: raw.specialtyName ?? "",
    employeeNote: raw.employeeNote ?? "",
    employeeReport: raw.employeeReport ?? "",
    montageRequest: Number(raw.montageRequest) || 0,
    payoutWish: raw.payoutWish,
    seen: Boolean(raw.seen),
    rental: Number(raw.rental) || 0,
    rentalComment: raw.rentalComment ?? "",
    rentals: asLines(raw.rentals),
    expense: Number(raw.expense) || 0,
    expenseComment: raw.expenseComment ?? "",
    expenses: asLines(raw.expenses),
    locked: Boolean(raw.locked),
  };
}

function roleLabel(event: TimesheetEvent) {
  if (event.kind === "TASK") return "Задача";
  if (event.kind === "OWNED") return "Мероприятие";
  if (event.kind === "MOUNT") return "Монтаж";
  return "Смена";
}

function metaLine(event: TimesheetEvent, withDate = false) {
  const bits: string[] = [];
  if (withDate && event.date) bits.push(event.date);
  if (event.time) bits.push(event.time);
  bits.push(roleLabel(event));
  if (event.specialtyName) bits.push(event.specialtyName);
  if (event.locked) bits.push("закрыто");
  return bits.join(" · ");
}

export function TimesheetView() {
  const [events, setEvents] = useState<TimesheetEvent[]>([]);
  const [freeExpenses, setFreeExpenses] = useState<FreeExpense[]>([]);
  const [closedMonths, setClosedMonths] = useState<Set<string>>(new Set());
  const [freeAmount, setFreeAmount] = useState("");
  const [freeComment, setFreeComment] = useState("");
  const [freeDate, setFreeDate] = useState(() => irkutskDayKey(new Date()));
  const [freeOpen, setFreeOpen] = useState(false);
  const [freeError, setFreeError] = useState("");
  const [carryDebt, setCarryDebt] = useState(0);
  const [canLead, setCanLead] = useState(false);
  const lens = useSyncExternalStore(
    subscribePrefs,
    readLens,
    (): TimesheetLens => "lead",
  );
  const order = useSyncExternalStore(
    subscribePrefs,
    readOrder,
    (): TimesheetOrder => "soon",
  );
  const [active, setActive] = useState<TimesheetEvent | null>(null);
  const [sheet, setSheet] = useState<Sheet>("card");
  const [briefFull, setBriefFull] = useState(false);
  const [dirtyBanner, setDirtyBanner] = useState(false);
  const [draft, setDraft] = useState({
    report: "",
    montage: "",
    payoutWish: "",
    rental: "",
    rentalComment: "",
    expense: "",
    expenseComment: "",
  });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [specQuoteId, setSpecQuoteId] = useState<string | null>(null);
  const [thread, setThread] = useState<TimesheetEvent | null>(null);

  async function load() {
    return applyTimesheet(await fetch("/api/me/timesheet"));
  }

  async function applyTimesheet(res: Response) {
    if (!res.ok) return null;
    const data = await res.json();
    const shifts: TimesheetEvent[] = Array.isArray(data.events)
      ? data.events.map((row: TimesheetEvent) => asEvent(row))
      : [];
    const tasks: TimesheetEvent[] = Array.isArray(data.tasks)
      ? data.tasks.map((row: TimesheetEvent) => asEvent(row))
      : [];
    const next = [...shifts, ...tasks];
    setEvents(next);
    setFreeExpenses(asFreeExpenses(data.freeExpenses));
    setClosedMonths(
      new Set(
        (Array.isArray(data.closes) ? data.closes : [])
          .filter(
            (row: { closedAt?: string | null; periodYm?: string }) =>
              row?.closedAt && typeof row.periodYm === "string",
          )
          .map((row: { periodYm: string }) => row.periodYm),
      ),
    );
    setCarryDebt(Number(data.carryDebt) || 0);
    setCanLead(Boolean(data.canLead));
    window.dispatchEvent(new Event(TIMESHEET_REFRESH_EVENT));
    return next;
  }

  useEffect(() => {
    if (window.localStorage.getItem(ORDER_KEY) === "new") {
      window.localStorage.setItem(ORDER_KEY, "past");
    }
  }, []);

  useEffect(() => {
    const refresh = () =>
      void fetch("/api/me/timesheet").then(applyTimesheet);
    refresh();
    void fetch("/api/me/activity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "TIMESHEET_OPEN" }),
    });
    const t = setInterval(refresh, 30_000);
    return () => clearInterval(t);
  }, []);

  function chooseOrder(next: TimesheetOrder) {
    writePref(ORDER_KEY, next);
  }

  function chooseLens(next: TimesheetLens) {
    writePref(LENS_KEY, next);
  }

  const todayKey = irkutskDayKey(new Date());
  const scoped = timesheetByLens(events, lens, canLead);
  const listed = sortTimesheet(visibleTimesheet(scoped, todayKey, order), order);
  const staffUnseen = events.some(
    (event) => event.kind !== "OWNED" && !event.seen && !event.locked,
  );
  const sections = listed.reduce<
    Array<{ key: string; label: string; items: TimesheetEvent[] }>
  >((groups, event) => {
    const key = event.dayKey || event.date || "без даты";
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(event);
    else groups.push({ key, label: event.date || "Без даты", items: [event] });
    return groups;
  }, []);

  function fillDraft(event: TimesheetEvent) {
    setDraft({
      report: event.employeeReport,
      montage: event.montageRequest ? String(event.montageRequest) : "",
      payoutWish: event.payoutWish ? String(event.payoutWish) : "",
      rental: "",
      rentalComment: "",
      expense: "",
      expenseComment: "",
    });
  }

  function openEvent(event: TimesheetEvent, next: Sheet = "card") {
    setActive(event);
    setSheet(next);
    setBriefFull(false);
    setFormError("");
    setDirtyBanner(next === "card" && event.briefChanged);
    fillDraft(event);
    const patch: Record<string, unknown> = {};
    if (next === "card") patch.briefSeen = true;
    if (!event.seen && event.kind !== "OWNED") patch.seen = true;
    if (!Object.keys(patch).length) return;
    void fetch("/api/me/timesheet", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...timesheetTarget(event), ...patch }),
    }).then(() => {
      setEvents((prev) =>
        prev.map((item) =>
          item.id === event.id
            ? {
                ...item,
                seen: true,
                briefChanged: next === "card" ? false : item.briefChanged,
              }
            : item,
        ),
      );
      void load();
    });
  }

  async function save(patch: Record<string, unknown>, stay = false) {
    if (!active || active.locked) return;
    setBusy(true);
    setFormError("");
    try {
      const res = await fetch("/api/me/timesheet", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...timesheetTarget(active), ...patch }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setFormError(typeof data.error === "string" ? data.error : "Не удалось сохранить");
        return;
      }
      const next = await load();
      const fresh = next?.find((event) => event.id === active.id);
      if (fresh) {
        setActive(fresh);
        setDraft((prev) => ({
          report: fresh.employeeReport,
          montage: fresh.montageRequest ? String(fresh.montageRequest) : "",
          payoutWish: fresh.payoutWish ? String(fresh.payoutWish) : "",
          rental: stay ? "" : prev.rental,
          rentalComment: stay ? "" : prev.rentalComment,
          expense: stay ? "" : prev.expense,
          expenseComment: stay ? "" : prev.expenseComment,
        }));
      }
      if (!stay) setSheet("card");
    } finally {
      setBusy(false);
    }
  }

  async function removeLine(event: TimesheetEvent, kind: "rental" | "expense", id: string) {
    if (event.locked || busy) return;
    setBusy(true);
    setFormError("");
    try {
      const res = await fetch("/api/me/timesheet", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...timesheetTarget(event),
          ...(kind === "rental" ? { rentalDeleteId: id } : { expenseDeleteId: id }),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setFormError(typeof data.error === "string" ? data.error : "Не удалось убрать строку");
        return;
      }
      const next = await load();
      if (active?.id === event.id) {
        const fresh = next?.find((item) => item.id === event.id);
        if (fresh) setActive(fresh);
      }
    } finally {
      setBusy(false);
    }
  }

  function addMoney(kind: "rental" | "expense") {
    const comment = (kind === "rental" ? draft.rentalComment : draft.expenseComment).trim();
    const amount = Number(kind === "rental" ? draft.rental : draft.expense) || 0;
    if (!comment) {
      setFormError(kind === "rental" ? "Напишите, что сдаёте" : "Напишите, на что расход");
      return;
    }
    if (amount <= 0) {
      setFormError("Укажите сумму");
      return;
    }
    void save(
      kind === "rental"
        ? { rentalAdd: { amount, comment } }
        : { expenseAdd: { amount, comment } },
      true,
    );
  }

  const freeLocked = closedMonths.has(freeDate.slice(0, 7));

  async function addFree() {
    const comment = freeComment.trim();
    const amount = Number(freeAmount) || 0;
    if (!comment) {
      setFreeError("Напишите, на что расход");
      return;
    }
    if (amount <= 0) {
      setFreeError("Укажите сумму");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(freeDate)) {
      setFreeError("Укажите дату");
      return;
    }
    setBusy(true);
    setFreeError("");
    try {
      const res = await fetch("/api/me/timesheet", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ freeExpenseAdd: { amount, comment, date: freeDate } }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setFreeError(typeof data.error === "string" ? data.error : "Не удалось сохранить");
        return;
      }
      setFreeAmount("");
      setFreeComment("");
      setFreeDate(irkutskDayKey(new Date()));
      setFreeOpen(false);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function removeFree(id: string) {
    if (busy) return;
    setBusy(true);
    setFreeError("");
    try {
      const res = await fetch("/api/me/timesheet", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ freeExpenseDeleteId: id }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setFreeError(typeof data.error === "string" ? data.error : "Не удалось убрать строку");
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full px-3 py-4 md:px-6 md:py-6">
      <PageHeader
        title="Табель"
        subtitle={
          carryDebt > 0
            ? `Долг с прошлого месяца ${formatMoney(carryDebt)}`
            : canLead
              ? lens === "lead"
                ? "Мероприятия, которые вы ведёте"
                : "Смены, где вы работаете"
              : "Смены и ваши мероприятия"
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div
          className="inline-flex rounded-full border border-[var(--line)] p-0.5"
          role="group"
          aria-label="Порядок мероприятий"
        >
          {(
            [
              ["soon", "Ближайшие"],
              ["past", "Прошедшие"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={order === value}
              onClick={() => chooseOrder(value)}
              className={`min-h-11 rounded-full px-4 text-sm ${
                order === value
                  ? "bg-[var(--ink)] text-[var(--bg)]"
                  : "text-[var(--muted)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {canLead ? (
          <button
            type="button"
            aria-pressed={lens === "lead"}
            aria-label={
              lens === "lead"
                ? staffUnseen
                  ? "Сейчас мероприятия, которые вы ведёте. Есть непросмотренные смены. Показать смены"
                  : "Сейчас мероприятия, которые вы ведёте. Показать смены"
                : "Сейчас смены, где вы работаете. Показать мероприятия"
            }
            title={lens === "lead" ? "Показать смены" : "Показать мероприятия"}
            onClick={() => chooseLens(lens === "lead" ? "staff" : "lead")}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--ink)] bg-[var(--ink)] px-4 text-sm text-[var(--bg)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            {lens === "lead" ? "Веду" : "Смена"}
            {lens === "lead" && staffUnseen ? (
              <span className="size-2 rounded-full bg-[var(--danger)]" aria-hidden />
            ) : null}
          </button>
        ) : null}
        <button
          type="button"
          aria-expanded={freeOpen}
          aria-label={freeOpen ? "Скрыть расход" : "Добавить расход вне учёта"}
          title="Вне учёта"
          disabled={busy}
          onClick={() => {
            setFreeError("");
            setFreeOpen((open) => !open);
          }}
          className="flex size-11 items-center justify-center rounded-full border border-dashed border-[var(--warning)] text-xl leading-none text-[var(--warning)]"
        >
          {freeOpen ? "×" : "+"}
        </button>
      </div>
      {freeOpen ? (
        <div className="mb-5 rounded-[var(--radius-md)] border border-dashed border-[var(--warning)] p-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_8rem_9rem_auto] sm:items-end">
            <label className="block text-xs text-[var(--muted)]">
              На что
              <input
                type="text"
                className="field mt-1 w-full"
                maxLength={500}
                disabled={busy}
                value={freeComment}
                onChange={(event) => setFreeComment(event.target.value)}
              />
            </label>
            <label className="block text-xs text-[var(--muted)]">
              Сумма
              <input
                type="number"
                min={0}
                className="field mt-1 w-full"
                disabled={busy}
                value={freeAmount}
                onChange={(event) => setFreeAmount(event.target.value)}
              />
            </label>
            <label className="block text-xs text-[var(--muted)]">
              Когда
              <input
                type="date"
                className="field mt-1 w-full"
                disabled={busy}
                value={freeDate}
                onChange={(event) => setFreeDate(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="min-h-11 rounded-[var(--radius-md)] bg-[var(--ink)] px-3 text-sm text-[var(--bg)] disabled:opacity-50"
              disabled={freeLocked || busy}
              onClick={() => void addFree()}
            >
              Добавить
            </button>
          </div>
          {freeError ? <p className="mt-2 text-sm text-[var(--danger)]">{freeError}</p> : null}
          {freeLocked ? (
            <p className="mt-2 text-xs text-[var(--muted)]">Табель за этот месяц закрыт</p>
          ) : null}
        </div>
      ) : null}
      {order === "past" ? (
        <p className="mb-4 text-sm text-[var(--muted)]">
          От ближней даты к ранней. Комментарий, расход и аренду можно указать, пока месяц не закрыт.
        </p>
      ) : null}
      <div className="space-y-5">
        {scoped.length === 0 ? (
          <p className="px-2 py-8 text-center text-sm text-[var(--muted)]">
            {canLead && lens === "lead" ? "Пока нет мероприятий" : "Пока нет назначений"}
          </p>
        ) : listed.length === 0 ? (
          <p className="px-2 py-8 text-center text-sm text-[var(--muted)]">
            {order === "past"
              ? "За последний месяц прошедших мероприятий пока нет"
              : canLead && lens === "lead"
                ? "Нет ближайших мероприятий"
                : "Нет ближайших смен"}
          </p>
        ) : (
          sections.map((section) => (
            <section key={section.key}>
              {section.label ? (
                <p className="px-1 text-2xl font-medium tracking-tight">{section.label}</p>
              ) : null}
              <div className={section.label ? "mt-2 space-y-2" : "space-y-2"}>
                {section.items.map((event) => (
                  <article
                    key={event.id}
                    className={`rounded-[var(--radius-md)] border bg-[var(--bg)] ${
                      event.seen ? "border-[var(--line)]" : "border-[var(--accent)]"
                    }`}
                  >
                    <div className="flex items-start gap-2 p-3">
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={() => openEvent(event)}
                      >
                        <p className="flex items-center gap-2 text-lg font-medium leading-snug">
                          <span className="truncate">{event.eventName}</span>
                          {event.briefChanged ? (
                            <span
                              className="size-2 shrink-0 rounded-full bg-[var(--danger)]"
                              aria-label="ТЗ изменилось"
                              title="ТЗ изменилось"
                            />
                          ) : null}
                        </p>
                        <p className="mt-1 text-sm text-[var(--muted)]">
                          {metaLine(event)}
                        </p>
                        {event.brief ? (
                          <p className="mt-2 line-clamp-2 text-sm leading-relaxed">{event.brief}</p>
                        ) : null}
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <RoundIcon
                          tone="rental"
                          label="Аренда"
                          onClick={() => openEvent(event, "rental")}
                        />
                        <RoundIcon
                          tone="expense"
                          label="Расход"
                          onClick={() => openEvent(event, "expense")}
                        />
                        <RoundIcon
                          tone="note"
                          label="Комментарий"
                          onClick={() => openEvent(event, "note")}
                        />
                      </div>
                    </div>
                    <MoneyChips
                      event={event}
                      busy={busy}
                      onRemove={(kind, id) => void removeLine(event, kind, id)}
                    />
                  </article>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
      {freeExpenses.length > 0 ? (
        <section className="mt-8">
          <p className="px-1 text-sm text-[var(--muted)]">Вне учёта</p>
          <ul className="mt-2">
            {freeExpenses.map((line) => {
              const cancelled = Boolean(line.cancelledAt);
              return (
              <li
                key={line.id}
                className={`border-t border-dashed border-[var(--line)] py-2 text-sm ${
                  cancelled ? "bg-[var(--table-head)] text-[var(--muted)]" : ""
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className={cancelled ? undefined : "text-[var(--warning)]"}>Расход</span>
                  <span className="tabular-nums">{formatMoney(line.amount)}</span>
                  <span className="shrink-0 text-[var(--muted)]">{freeDayLabel(line.createdAt)}</span>
                  <span className="min-w-0 flex-1 truncate text-[var(--muted)]">{line.comment}</span>
                  <button
                    type="button"
                    className="flex size-11 shrink-0 items-center justify-center text-lg text-[var(--muted)] disabled:opacity-40"
                    aria-label="Убрать расход"
                    disabled={busy}
                    onClick={() => void removeFree(line.id)}
                  >
                    ×
                  </button>
                </div>
                {cancelled ? (
                  <p className="mt-1 pl-0 text-xs">Отменено: {line.cancelComment}</p>
                ) : null}
              </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      <SideDrawer
        open={!!active}
        onClose={() => setActive(null)}
        from="auto"
        zIndex={90}
        labelledBy="timesheet-event-title"
        className="calendar-sheet timesheet-peek action-sheet-panel"
      >
        {active ? (
          <div className="flex max-h-[70dvh] min-h-0 flex-col overflow-hidden">
            <PeekHeader
              onClose={() => (sheet === "card" ? setActive(null) : setSheet("card"))}
              closeVariant={sheet === "card" ? "close" : "back"}
              kind={
                sheet === "rental"
                  ? "Аренда"
                  : sheet === "expense"
                    ? "Расход"
                    : sheet === "note"
                      ? "Комментарий"
                      : roleLabel(active)
              }
              kindId="timesheet-event-kind"
            >
              <h2
                id="timesheet-event-title"
                className="font-display text-lg font-medium leading-snug text-[var(--ink)]"
              >
                {active.eventName}
              </h2>
            </PeekHeader>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 text-sm">
              {sheet === "card" ? (
                <>
                  {dirtyBanner ? (
                    <p className="text-sm font-medium text-[var(--danger)]">ТЗ изменилось</p>
                  ) : null}
                  <p className="text-sm text-[var(--muted)]">{metaLine(active, true)}</p>
                  {active.place ? <p>{active.place}</p> : null}
                  {active.employeeNote ? (
                    <p className="border-t border-[var(--line)] pt-3 leading-relaxed">
                      {active.employeeNote}
                    </p>
                  ) : null}
                  {active.brief ? (
                    <div className="space-y-2 border-t border-[var(--line)] pt-3">
                      <p
                        className={
                          briefFull
                            ? "whitespace-pre-wrap leading-relaxed"
                            : "line-clamp-4 whitespace-pre-wrap leading-relaxed"
                        }
                      >
                        {active.brief}
                      </p>
                      <button
                        type="button"
                        className="min-h-11 text-sm text-[var(--accent)]"
                        onClick={() => setBriefFull((open) => !open)}
                      >
                        {briefFull ? "Свернуть" : "Всё ТЗ"}
                      </button>
                    </div>
                  ) : (
                    <p className="border-t border-[var(--line)] pt-3 text-[var(--muted)]">
                      ТЗ пока пустое
                    </p>
                  )}
                  <MoneyChips
                    event={active}
                    busy={busy}
                    onRemove={(kind, id) => void removeLine(active, kind, id)}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <SheetButton onClick={() => setSheet("rental")}>Аренда</SheetButton>
                    <SheetButton onClick={() => setSheet("expense")}>Расход</SheetButton>
                    <SheetButton onClick={() => setSheet("note")}>Комментарий</SheetButton>
                    {active.quoteId ? (
                      <SheetButton onClick={() => setThread(active)}>Чат</SheetButton>
                    ) : null}
                    {active.quoteId ? (
                      <button
                        type="button"
                        className="min-h-11 rounded-[var(--radius-md)] bg-[var(--accent)] px-3 text-sm text-[var(--accent-ink)]"
                        onClick={() => setSpecQuoteId(active.quoteId)}
                      >
                        Спецификация
                      </button>
                    ) : null}
                  </div>
                </>
              ) : null}
              {sheet === "rental" ? (
                <LinesForm
                  title="Аренда вашего оборудования"
                  hint="Сумма попадёт в строку аренды. В выручку мероприятия она не входит."
                  commentLabel="Что сдаёте"
                  comment={draft.rentalComment}
                  amount={draft.rental}
                  lines={active.rentals}
                  tone="rental"
                  error={formError}
                  disabled={active.locked || busy}
                  onComment={(rentalComment) => setDraft((d) => ({ ...d, rentalComment }))}
                  onAmount={(rental) => setDraft((d) => ({ ...d, rental }))}
                  onAdd={() => addMoney("rental")}
                  onRemove={(id) => void removeLine(active, "rental", id)}
                />
              ) : null}
              {sheet === "expense" ? (
                <LinesForm
                  title="Расход"
                  hint="Компенсация, которую нужно вернуть. Напишите, на что ушли деньги."
                  commentLabel="На что"
                  comment={draft.expenseComment}
                  amount={draft.expense}
                  lines={active.expenses}
                  tone="expense"
                  error={formError}
                  disabled={active.locked || busy}
                  onComment={(expenseComment) => setDraft((d) => ({ ...d, expenseComment }))}
                  onAmount={(expense) => setDraft((d) => ({ ...d, expense }))}
                  onAdd={() => addMoney("expense")}
                  onRemove={(id) => void removeLine(active, "expense", id)}
                />
              ) : null}
              {sheet === "note" ? (
                <div className="space-y-3">
                  <p className="font-medium">
                    {active.kind === "TASK"
                      ? "Комментарий"
                      : active.dayKey && active.dayKey < todayKey
                        ? "Как прошло"
                        : active.kind === "OWNED"
                          ? "Комментарий"
                          : "Что делали на мероприятии"}
                  </p>
                  {active.dayKey && active.dayKey < todayKey ? (
                    <p className="text-xs text-[var(--muted)]">
                      {active.locked
                        ? "Табель за этот месяц закрыт."
                        : "Можно дописать, пока месяц не закрыт."}
                    </p>
                  ) : null}
                  <textarea
                    className="field min-h-28 w-full"
                    placeholder={
                      active.kind === "TASK" ? undefined : "Что было на мероприятии"
                    }
                    disabled={active.locked || busy}
                    value={draft.report}
                    onChange={(e) => setDraft((d) => ({ ...d, report: e.target.value }))}
                  />
                  {active.kind === "TASK" ? (
                    <label className="block text-xs text-[var(--muted)]">
                      Пожелание по оплате
                      <input
                        type="number"
                        min={0}
                        className="field mt-1 w-full"
                        disabled={active.locked || busy}
                        value={draft.payoutWish}
                        onChange={(e) => setDraft((d) => ({ ...d, payoutWish: e.target.value }))}
                      />
                    </label>
                  ) : null}
                  {active.kind !== "TASK" && active.kind !== "OWNED" ? (
                    <label className="block text-xs text-[var(--muted)]">
                      Запрашиваю за монтаж
                      <input
                        type="number"
                        min={0}
                        className="field mt-1 w-full"
                        disabled={active.locked || busy}
                        value={draft.montage}
                        onChange={(e) => setDraft((d) => ({ ...d, montage: e.target.value }))}
                      />
                    </label>
                  ) : null}
                  {active.kind === "TASK" ? (
                    <p className="text-xs text-[var(--muted)]">
                      Это просьба. В выплату она попадёт, только когда менеджер запишет свою сумму.
                    </p>
                  ) : null}
                  {formError ? <p className="text-sm text-[var(--danger)]">{formError}</p> : null}
                  <button
                    type="button"
                    className="min-h-11 rounded-[var(--radius-md)] bg-[var(--ink)] px-3 text-sm text-[var(--bg)] disabled:opacity-50"
                    disabled={active.locked || busy}
                    onClick={() =>
                      void save(
                        active.kind === "TASK"
                          ? {
                              employeeReport: draft.report,
                              payoutWish: Number(draft.payoutWish) || 0,
                            }
                          : active.kind === "OWNED"
                            ? { employeeReport: draft.report }
                            : {
                                employeeReport: draft.report,
                                montageRequest: Number(draft.montage) || 0,
                              },
                      )
                    }
                  >
                    Сохранить
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </SideDrawer>
      {thread?.quoteId ? (
        <QuoteThread
          quoteId={thread.quoteId}
          title={thread.eventName}
          onClose={() => setThread(null)}
        />
      ) : null}
      {specQuoteId ? (
        <SpecPdfPreview
          quoteId={specQuoteId}
          mode="modal"
          onClose={() => setSpecQuoteId(null)}
        />
      ) : null}
    </div>
  );
}

function SheetButton({
  children,
  onClick,
}: {
  children: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-11 rounded-[var(--radius-md)] border border-[var(--line)] px-3 text-sm"
    >
      {children}
    </button>
  );
}

function RoundIcon({
  tone,
  label,
  onClick,
}: {
  tone: "rental" | "expense" | "note";
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={`flex size-11 items-center justify-center rounded-full text-white ${
        tone === "rental"
          ? "bg-[var(--success)]"
          : tone === "expense"
            ? "bg-[var(--warning)]"
            : "bg-[var(--accent)]"
      }`}
    >
      {tone === "note" ? (
        <IconMessageCircle size={ICON_SIZE.lg} />
      ) : (
        <span className="text-base font-medium">₽</span>
      )}
    </button>
  );
}

function MoneyChips({
  event,
  busy,
  onRemove,
}: {
  event: TimesheetEvent;
  busy: boolean;
  onRemove: (kind: "rental" | "expense", id: string) => void;
}) {
  if (event.rentals.length === 0 && event.expenses.length === 0) return null;
  const locked = event.locked || busy;
  return (
    <ul className="space-y-1 px-3 pb-3">
      {event.rentals.map((line) => (
        <MoneyChip
          key={line.id}
          tone="rental"
          line={line}
          locked={locked}
          onRemove={() => onRemove("rental", line.id)}
        />
      ))}
      {event.expenses.map((line) => (
        <MoneyChip
          key={line.id}
          tone="expense"
          line={line}
          locked={locked}
          onRemove={() => onRemove("expense", line.id)}
        />
      ))}
    </ul>
  );
}

function MoneyChip({
  tone,
  line,
  locked,
  onRemove,
}: {
  tone: "rental" | "expense";
  line: MoneyLine;
  locked: boolean;
  onRemove: () => void;
}) {
  return (
    <li className="flex items-center gap-2 border-t border-[var(--line)] py-2 text-sm">
      <span className={tone === "rental" ? "text-[var(--success)]" : "text-[var(--warning)]"}>
        {tone === "rental" ? "Аренда" : "Расход"}
      </span>
      <span className="tabular-nums">{formatMoney(line.amount)}</span>
      <span className="min-w-0 flex-1 truncate text-[var(--muted)]">{line.comment}</span>
      {locked ? null : (
        <button
          type="button"
          className="flex size-11 shrink-0 items-center justify-center text-lg text-[var(--muted)]"
          aria-label={tone === "rental" ? "Убрать аренду" : "Убрать расход"}
          onClick={onRemove}
        >
          ×
        </button>
      )}
    </li>
  );
}

function LinesForm({
  title,
  hint,
  commentLabel,
  comment,
  amount,
  lines,
  tone,
  error,
  disabled,
  onComment,
  onAmount,
  onAdd,
  onRemove,
}: {
  title: string;
  hint: string;
  commentLabel: string;
  comment: string;
  amount: string;
  lines: MoneyLine[];
  tone: "rental" | "expense";
  error: string;
  disabled: boolean;
  onComment: (value: string) => void;
  onAmount: (value: string) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="space-y-3">
      <p className="font-medium">{title}</p>
      <p className="text-xs leading-relaxed text-[var(--muted)]">{hint}</p>
      {lines.length > 0 ? (
        <ul>
          {lines.map((line) => (
            <MoneyChip
              key={line.id}
              tone={tone}
              line={line}
              locked={disabled}
              onRemove={() => onRemove(line.id)}
            />
          ))}
        </ul>
      ) : null}
      <label className="block text-xs text-[var(--muted)]">
        {commentLabel}
        <input
          type="text"
          className="field mt-1 w-full"
          maxLength={500}
          disabled={disabled}
          value={comment}
          onChange={(e) => onComment(e.target.value)}
        />
      </label>
      <label className="block text-xs text-[var(--muted)]">
        Сумма
        <input
          type="number"
          min={0}
          className="field mt-1 w-full"
          disabled={disabled}
          value={amount}
          onChange={(e) => onAmount(e.target.value)}
        />
      </label>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <button
        type="button"
        className="min-h-11 rounded-[var(--radius-md)] bg-[var(--ink)] px-3 text-sm text-[var(--bg)] disabled:opacity-50"
        disabled={disabled}
        onClick={onAdd}
      >
        Добавить
      </button>
    </div>
  );
}
