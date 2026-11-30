"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useState,
  type SetStateAction,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PersonPayPanel } from "@/components/PersonPayPanel";
import { EmptyState, PageHeader, PaymentFlags, SortableTh, StatusBadge, TableColumns, useTableSort, type LifecycleStatus } from "@/components/ui";
import { OWNER_SHORT, type CatalogOwnerValue } from "@/lib/catalog-owner";
import { eventPayTone, type EventPayTone } from "@/lib/event-pay-tone";
import { formatMoney } from "@/lib/format";
import { staffRowMatchesFirm } from "@/lib/payouts";
import { readViewMemory, writeViewMemory } from "@/lib/view-memory";
import { useRememberedState } from "@/lib/use-view-memory";
import {
  formatYearMonthLabel,
  parseYearMonth,
  shiftYearMonth,
  toYearMonthParam,
} from "@/lib/period";
import { PayoutsEventsLedger } from "@/components/payouts-events/PayoutsEventsLedger";

type Tab =
  | "desk"
  | "freelancers"
  | "compensations"
  | "vendors"
  | "events"
  | "ledger"
  | "history";

type DeskRow = {
  userId: string;
  payeeName: string;
  periodYm: string;
  owners?: CatalogOwnerValue[];
  accrued: number;
  advances: number;
  carry: number;
  paid: number;
  toHand: number;
  hasComment: boolean;
  closed: boolean;
};

type QueueRow = {
  sourceKey: string;
  kind: string;
  periodYm: string;
  payeeName: string;
  userId: string | null;
  quoteId: string | null;
  quoteName: string;
  quoteDate: string;
  specialtyName: string;
  amount: number;
  owners?: CatalogOwnerValue[];
  expenseClass?: "compensation" | "vendor";
};

type LedgerRow = {
  id: string;
  sourceKey: string;
  kind: string;
  periodYm: string;
  payeeName: string;
  userId: string | null;
  amount: number;
  paidAt: string | null;
  paidByName: string | null;
  detail: string;
};

type EventRow = {
  id: string;
  proposalNumber: string;
  eventName: string;
  client: string;
  date: string;
  eventDate: string | null;
  lifecycle: string;
  paid: boolean;
  invoiceSent: boolean;
  paymentComment: string;
  managerName: string;
};

type Board = {
  previousYm: string;
  ym: string;
  label: string;
  desk: DeskRow[];
  compensation: QueueRow[];
  compensationTotal: number;
  ledger: LedgerRow[];
  queue: {
    freelancers: QueueRow[];
    expenses: QueueRow[];
    freelancerTotal: number;
    expenseTotal: number;
  };
  events?: EventRow[];
};

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "desk", label: "К выдаче" },
  { id: "freelancers", label: "Фрилансеры" },
  { id: "compensations", label: "Компенсации" },
  { id: "vendors", label: "Подрядчики" },
  { id: "events", label: "Мероприятия" },
  { id: "ledger", label: "По мероприятиям" },
  { id: "history", label: "История" },
];

const FIRMS: Array<{ value: CatalogOwnerValue | "all"; label: string }> = [
  { value: "all", label: "Все" },
  { value: "SHOW_MASTER", label: "ШМ" },
  { value: "DIAKOM", label: "ДК" },
  { value: "NE_EVENT", label: "NE" },
];

const KIND_LABEL: Record<string, string> = {
  STAFF_MONTH: "Зарплата",
  FREELANCER_EVENT: "Фриланс",
  EVENT_EXPENSE: "Подрядчик",
  COMPENSATION: "Компенсация",
  ADVANCE: "Аванс",
  BONUS: "Премия",
  PENALTY: "Штраф",
};

function isTab(value: string): value is Tab {
  return TABS.some((tab) => tab.id === value);
}

function deskSortValue(row: DeskRow, key: string) {
  if (key === "name") return row.payeeName;
  if (key === "accrued") return row.accrued;
  if (key === "advances") return row.advances;
  if (key === "toHand") return row.toHand;
  return null;
}

function historySortValue(row: LedgerRow, key: string) {
  if (key === "when") return row.paidAt || "";
  if (key === "who") return row.payeeName;
  if (key === "kind") return KIND_LABEL[row.kind] || row.kind;
  if (key === "detail") return row.detail;
  if (key === "amount") return row.amount;
  return null;
}

function queueSortValue(row: QueueRow, key: string) {
  if (key === "name") return row.payeeName;
  if (key === "event") return row.quoteName;
  if (key === "amount") return row.amount;
  if (key === "period") return row.periodYm;
  return null;
}

function formatPaidAt(iso: string | null) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

const PAYOUT_TAB_KEY = "payouts.tab";
const PAYOUT_YM_KEY = "payouts.ym";
const PAYOUT_USER_KEY = "payouts.user";

function rememberedTab(initialTab: string, fallback: Tab): Tab {
  if (isTab(initialTab)) return initialTab;
  const stored = readViewMemory<Tab>(PAYOUT_TAB_KEY);
  return stored && isTab(stored) ? stored : fallback;
}

function rememberedString(key: string, initial: string, fallback: string) {
  return initial || readViewMemory<string>(key) || fallback;
}

function requestBoard(period: string) {
  const params = new URLSearchParams();
  if (period) params.set("ym", period);
  return fetch(`/api/payouts?${params}`);
}

export function PayoutsView({
  canDeleteHistory = false,
  initialTab = "",
  initialYm = "",
  initialUserId = "",
  allowedOwners = [],
}: {
  canDeleteHistory?: boolean;
  initialTab?: string;
  initialYm?: string;
  initialUserId?: string;
  /** Фирмы из карточки. Пусто — все. */
  allowedOwners?: CatalogOwnerValue[];
}) {
  const router = useRouter();
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const [tab, setTabState] = useState<Tab>(() =>
    rememberedTab(initialTab, "desk"),
  );
  const [ym, setYmState] = useState(() =>
    rememberedString(PAYOUT_YM_KEY, initialYm, ""),
  );
  const [userId, setUserIdState] = useState(() =>
    rememberedString(PAYOUT_USER_KEY, initialUserId, ""),
  );
  const initialKey = [initialTab, initialYm, initialUserId].join("\n");
  const [seenInitialKey, setSeenInitialKey] = useState(initialKey);
  if (seenInitialKey !== initialKey) {
    setSeenInitialKey(initialKey);
    setTabState(rememberedTab(initialTab, tab));
    setYmState(rememberedString(PAYOUT_YM_KEY, initialYm, ym));
    setUserIdState(rememberedString(PAYOUT_USER_KEY, initialUserId, userId));
  }
  const [firm, setFirm] = useRememberedState<CatalogOwnerValue | "all">(
    "payouts.firm",
    "all",
  );
  const firmOptions =
    allowedOwners.length > 0
      ? FIRMS.filter(
          (option) => option.value === "all" || allowedOwners.includes(option.value),
        )
      : FIRMS;
  const [query, setQuery] = useRememberedState("payouts.query", "");

  const setTab = useCallback((next: Tab) => {
    setTabState(next);
    writeViewMemory(PAYOUT_TAB_KEY, next);
  }, []);

  const setYm = useCallback((action: SetStateAction<string>) => {
    setYmState((prev) => {
      const next = typeof action === "function" ? action(prev) : action;
      writeViewMemory(PAYOUT_YM_KEY, next);
      return next;
    });
  }, []);

  const setUserId = useCallback((next: string) => {
    setUserIdState(next);
    writeViewMemory(PAYOUT_USER_KEY, next);
  }, []);

  useEffect(() => {
    if (firm === "all") return;
    if (allowedOwners.length === 0 || allowedOwners.includes(firm)) return;
    setFirm("all");
  }, [firm, allowedOwners, setFirm]);

  useLayoutEffect(() => {
    if (isTab(initialTab)) writeViewMemory(PAYOUT_TAB_KEY, initialTab);
    if (initialYm) writeViewMemory(PAYOUT_YM_KEY, initialYm);
    if (initialUserId) writeViewMemory(PAYOUT_USER_KEY, initialUserId);
  }, [initialTab, initialYm, initialUserId]);
  const [busy, setBusy] = useState(false);
  const [payAsk, setPayAsk] = useState<{
    sourceKey: string;
    name: string;
    amount: string;
  } | null>(null);

  async function load(period = ym) {
    await applyBoard(await requestBoard(period));
  }

  async function applyBoard(res: Response) {
    if (!res.ok) {
      setError("Нет доступа или не удалось загрузить оплаты");
      return;
    }
    const data = (await res.json()) as Board;
    setBoard(data);
    setYm((current) => current || data.ym);
    setError("");
  }

  const onBoardLoaded = useEffectEvent((res: Response) => applyBoard(res));

  useEffect(() => {
    void requestBoard(ym).then((res) => onBoardLoaded(res));
  }, [ym]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (tab !== "desk") params.set("tab", tab);
    if (ym) params.set("ym", ym);
    if (userId && tab === "desk") params.set("user", userId);
    const next = params.size ? `/payouts?${params}` : "/payouts";
    router.replace(next, { scroll: false });
  }, [tab, ym, userId, router]);

  const needle = query.trim().toLowerCase();
  const deskRows = useMemo(() => {
    const rows = (board?.desk ?? []).filter((row) => staffRowMatchesFirm(row.owners, firm));
    if (!needle) return rows;
    return rows.filter((row) => row.payeeName.toLowerCase().includes(needle));
  }, [board, firm, needle]);
  const { sorted: sortedDesk, sort: deskSort, onSort: onDeskSort } = useTableSort(
    deskRows,
    deskSortValue,
    "payouts.desk",
  );
  const { sorted: sortedHistory, sort: historySort, onSort: onHistorySort } = useTableSort(
    board?.ledger ?? [],
    historySortValue,
    "payouts.history",
  );
  const totals = useMemo(
    () => ({
      accrued: deskRows.reduce((sum, row) => sum + row.accrued, 0),
      advances: deskRows.reduce((sum, row) => sum + row.advances, 0),
      carry: deskRows.reduce((sum, row) => sum + row.carry, 0),
      toHand: deskRows.reduce((sum, row) => sum + row.toHand, 0),
    }),
    [deskRows],
  );
  const compensationRows = useMemo(() => {
    const rows = (board?.compensation ?? []).filter(
      (row) => (!ym || row.periodYm === ym) && staffRowMatchesFirm(row.owners, firm),
    );
    if (!needle) return rows;
    return rows.filter((row) => row.payeeName.toLowerCase().includes(needle));
  }, [board, ym, needle, firm]);
  const paidCompensationIds = useMemo(() => {
    const ids = new Set<string>();
    for (const row of board?.ledger ?? []) {
      if (row.kind === "COMPENSATION" && row.sourceKey.startsWith("compensation:")) {
        ids.add(row.sourceKey.slice("compensation:".length));
      }
    }
    return ids;
  }, [board]);

  const eventRows = useMemo(() => {
    const toneRank: Record<EventPayTone, number> = { red: 0, yellow: 1, none: 2 };
    const rows = (board?.events ?? []).filter((row) => {
      if (!needle) return true;
      const hay = `${row.eventName} ${row.client} ${row.proposalNumber} ${row.managerName}`.toLowerCase();
      return hay.includes(needle);
    });
    return rows
      .map((row) => ({
        ...row,
        tone: eventPayTone(row.eventDate ? new Date(row.eventDate) : null, row.paid),
      }))
      .sort((a, b) => {
        const tone = toneRank[a.tone] - toneRank[b.tone];
        if (tone !== 0) return tone;
        return (b.eventDate || "").localeCompare(a.eventDate || "");
      });
  }, [board, needle]);

  const periodLabel = board?.label || (ym ? formatYearMonthLabel(parseYearMonth(ym)) : "");
  const tabMoney: Record<Tab, string> = {
    desk: formatMoney(totals.toHand),
    freelancers: formatMoney(board?.queue.freelancerTotal ?? 0),
    compensations: formatMoney(compensationRows.reduce((sum, row) => sum + row.amount, 0)),
    vendors: formatMoney(board?.queue.expenseTotal ?? 0),
    events: String(eventRows.filter((row) => row.tone === "red").length || ""),
    ledger: "",
    history: "",
  };

  function moveMonth(delta: number) {
    const current = parseYearMonth(ym || board?.ym || null);
    const next = toYearMonthParam(shiftYearMonth(current, delta));
    const cap = toYearMonthParam({
      year: new Date().getFullYear(),
      month: new Date().getMonth(),
    });
    if (next > cap) return;
    setUserId("");
    setYm(next);
  }

  async function mark(sourceKeys: string[], paid: boolean, issuedAmount?: number) {
    if (sourceKeys.length === 0) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/payouts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceKeys, paid, issuedAmount }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok || data.error) {
        setError(data.error || "Не удалось сохранить");
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function payCompensation(row: QueueRow) {
    const expenseId = row.sourceKey.startsWith("compensation:")
      ? row.sourceKey.slice("compensation:".length)
      : "";
    if (!expenseId) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/payouts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ compensationId: expenseId }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok || data.error) {
        setError(data.error || "Не удалось выдать компенсацию");
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function editAmount(sourceKey: string, amount: number) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/payouts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceKeys: [sourceKey], amount }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok || data.error) {
        setError(data.error || "Не удалось изменить сумму");
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function unpayHistory(sourceKey: string) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/payouts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceKeys: [sourceKey], unpay: true }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok || data.error) {
        setError(data.error || "Не удалось отменить");
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function removeHistory(sourceKey: string) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/payouts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceKeys: [sourceKey], void: true }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok || data.error) {
        setError(data.error || "Не удалось списать");
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function patchEvent(
    id: string,
    data: { paid?: boolean; invoiceSent?: boolean; paymentComment?: string },
  ) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/quotes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        setError("Не удалось сохранить оплату мероприятия");
        return;
      }
      setBoard((prev) =>
        prev
          ? {
              ...prev,
              events: (prev.events ?? []).map((row) =>
                row.id === id ? { ...row, ...data } : row,
              ),
            }
          : prev,
      );
    } finally {
      setBusy(false);
    }
  }

  const showMonthTools =
    tab === "desk" || tab === "compensations" || tab === "events" || tab === "ledger";

  return (
    <div className="w-full px-4 py-6 md:px-6">
      <PageHeader title="Оплаты" subtitle="Касса месяца, фриланс, компенсации и подрядчики" />

      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-[var(--line)]">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`shrink-0 border-b-2 px-3 py-2 text-sm ${
              tab === item.id
                ? "border-[var(--accent)] text-[var(--ink)]"
                : "border-transparent text-[var(--muted)] hover:text-[var(--ink)]"
            }`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
            {tabMoney[item.id] ? (
              <span
                className={`ml-2 tabular-nums ${
                  item.id === "events" ? "text-[var(--danger)]" : "text-[var(--muted)]"
                }`}
              >
                {tabMoney[item.id]}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {showMonthTools ? (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {tab !== "events" ? (
            <>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className="rounded-md px-2 py-1 text-sm text-[var(--muted)] hover:text-[var(--ink)]"
                  onClick={() => moveMonth(-1)}
                  aria-label="Предыдущий месяц"
                >
                  ←
                </button>
                <span className="min-w-36 text-center text-sm">{periodLabel}</span>
                <button
                  type="button"
                  className="rounded-md px-2 py-1 text-sm text-[var(--muted)] hover:text-[var(--ink)]"
                  onClick={() => moveMonth(1)}
                  aria-label="Следующий месяц"
                >
                  →
                </button>
              </div>
              <div className="flex rounded-lg border border-[var(--line)] p-0.5" role="group">
                {firmOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={`rounded-md px-2.5 py-1 text-sm ${
                      firm === option.value
                        ? "bg-[var(--selected)] text-[var(--ink)]"
                        : "text-[var(--muted)]"
                    }`}
                    aria-pressed={firm === option.value}
                    onClick={() => setFirm(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="text-xs text-[var(--muted)]">
              Жёлтым — дата уже прошла. Красным — не оплачено больше 14 дней.
            </p>
          )}
          <input
            className="field w-48"
            placeholder="Поиск"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      ) : null}

      {error ? <p className="mb-3 text-sm text-[var(--danger)]">{error}</p> : null}
      {!board ? <p className="text-[var(--muted)]">Загрузка…</p> : null}

      {board && tab === "desk" ? (
        <>
          <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
            <Kpi label="Начислено" value={totals.accrued} />
            <Kpi label="Авансы" value={totals.advances} />
            <Kpi label="Перенос" value={totals.carry} signed />
            <Kpi label="К выдаче" value={totals.toHand} signed accent />
          </div>
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(22rem,0.85fr)]">
            <div className={userId ? "hidden xl:block" : ""}>
              {sortedDesk.length === 0 ? (
                <EmptyState title="Нет сотрудников за этот месяц" />
              ) : (
                <TableColumns
                  tableId="payouts.desk"
                  className="data-table-shell overflow-x-auto rounded-xl border border-[var(--line)]"
                >
                  <table className="data-table w-full text-left text-sm">
                    <thead className="bg-[var(--table-head)] text-caption text-[var(--muted)] font-medium">
                      <tr>
                        <SortableTh label="Сотрудник" sortKey="name" state={deskSort} onSort={onDeskSort} className="px-3 py-2" />
                        <th data-col="firm" data-label="Фирма" className="px-3 py-2">Фирма</th>
                        <SortableTh label="Начислено" sortKey="accrued" state={deskSort} onSort={onDeskSort} className="px-3 py-2" align="right" />
                        <SortableTh label="Аванс" sortKey="advances" state={deskSort} onSort={onDeskSort} className="px-3 py-2" align="right" />
                        <SortableTh label="К выдаче" sortKey="toHand" state={deskSort} onSort={onDeskSort} className="px-3 py-2" align="right" />
                      </tr>
                    </thead>
                    <tbody>
                      {sortedDesk.map((row) => (
                        <tr
                          key={row.userId}
                          role="button"
                          tabIndex={0}
                          className={`cursor-pointer border-t border-[var(--line)] ${
                            userId === row.userId ? "bg-[var(--selected)]" : "hover:bg-[var(--header-hover)]"
                          }`}
                          onClick={() => setUserId(row.userId)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              setUserId(row.userId);
                            }
                          }}
                        >
                          <td data-col="name" className="px-3 py-2">
                            <span className="inline-flex items-center gap-2">
                              {row.hasComment ? (
                                <span
                                  className="size-1.5 rounded-full bg-[var(--accent)]"
                                  title="Есть комментарий в табеле"
                                />
                              ) : null}
                              {row.payeeName}
                            </span>
                          </td>
                          <td data-col="firm" className="px-3 py-2 text-[var(--muted)]">
                            {(row.owners ?? []).map((owner) => OWNER_SHORT[owner]).join(" ") || "—"}
                          </td>
                          <td data-col="accrued" className="px-3 py-2 text-right tabular-nums">{formatMoney(row.accrued)}</td>
                          <td data-col="advances" className="px-3 py-2 text-right tabular-nums">{formatMoney(row.advances)}</td>
                          <td data-col="toHand" className="px-3 py-2 text-right font-medium tabular-nums">
                            {formatMoney(row.toHand)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableColumns>
              )}
            </div>
            {userId ? (
              <PersonPayPanel
                userId={userId}
                periodYm={ym || board.ym}
                periodLabel={periodLabel}
                paidCompensationIds={paidCompensationIds}
                onBack={() => setUserId("")}
                onChanged={() => void load()}
              />
            ) : (
              <p className="hidden rounded-xl border border-dashed border-[var(--line)] px-4 py-10 text-center text-sm text-[var(--muted)] xl:block">
                Выберите сотрудника
              </p>
            )}
          </div>
        </>
      ) : null}

      {board && tab === "freelancers" ? (
        <QueueTable
          rows={board.queue.freelancers}
          empty="Нет выплат фрилансерам"
          memoryKey="payouts.freelancers"
          busy={busy}
          onPay={(row) =>
            setPayAsk({ sourceKey: row.sourceKey, name: row.payeeName, amount: String(row.amount) })
          }
        />
      ) : null}

      {board && tab === "compensations" ? (
        compensationRows.length === 0 ? (
          <EmptyState title="Нет компенсаций за этот месяц" />
        ) : (
          <TableColumns
            tableId="payouts.compensations"
            className="data-table-shell overflow-x-auto rounded-xl border border-[var(--line)]"
          >
            <table className="data-table w-full text-left text-sm">
              <thead className="bg-[var(--table-head)] text-caption text-[var(--muted)] font-medium">
                <tr>
                  <th data-col="person" data-label="Сотрудник" className="px-3 py-2">Сотрудник</th>
                  <th data-col="event" data-label="Мероприятие" className="px-3 py-2">Мероприятие</th>
                  <th data-col="note" data-label="Комментарий" className="px-3 py-2">Комментарий</th>
                  <th data-col="amount" data-label="Сумма" className="px-3 py-2 text-right">Сумма</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {compensationRows.map((row) => (
                  <tr key={row.sourceKey} className="border-t border-[var(--line)]">
                    <td data-col="person" className="px-3 py-2">{row.payeeName}</td>
                    <td data-col="event" className="px-3 py-2">{row.quoteName || "—"}</td>
                    <td data-col="note" className="px-3 py-2 text-[var(--muted)]">{row.specialtyName || "—"}</td>
                    <td data-col="amount" className="px-3 py-2 text-right tabular-nums">{formatMoney(row.amount)}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        className="text-sm text-[var(--accent)]"
                        disabled={busy}
                        onClick={() => void payCompensation(row)}
                      >
                        Выдать
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableColumns>
        )
      ) : null}

      {board && tab === "events" ? (
        <EventsTable
          rows={eventRows}
          busy={busy}
          onPatch={(id, data) => void patchEvent(id, data)}
        />
      ) : null}

      {tab === "ledger" ? (
        <PayoutsEventsLedger
          ym={ym || board?.ym || ""}
          firm={firm}
          query={query}
          onChanged={() => void load()}
        />
      ) : null}

      {board && tab === "vendors" ? (
        <QueueTable
          rows={board.queue.expenses ?? []}
          empty="Нет расходов подрядчикам"
          memoryKey="payouts.vendors"
          busy={busy}
          onPay={(row) =>
            setPayAsk({
              sourceKey: row.sourceKey,
              name: row.payeeName,
              amount: String(row.amount),
            })
          }
        />
      ) : null}

      {board && tab === "history" ? (
        board.ledger.length === 0 ? (
          <EmptyState title="История пуста" />
        ) : (
          <TableColumns
            tableId="payouts.history"
            className="data-table-shell overflow-x-auto rounded-xl border border-[var(--line)]"
          >
            <table className="data-table w-full text-left text-sm">
              <thead className="bg-[var(--table-head)] text-caption text-[var(--muted)] font-medium">
                <tr>
                  <SortableTh label="Когда" sortKey="when" state={historySort} onSort={onHistorySort} className="px-3 py-2" />
                  <SortableTh label="Кому" sortKey="who" state={historySort} onSort={onHistorySort} className="px-3 py-2" />
                  <SortableTh label="Тип" sortKey="kind" state={historySort} onSort={onHistorySort} className="px-3 py-2" />
                  <SortableTh label="Детали" sortKey="detail" state={historySort} onSort={onHistorySort} className="px-3 py-2" />
                  <SortableTh label="Сумма" sortKey="amount" state={historySort} onSort={onHistorySort} className="px-3 py-2" align="right" />
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {sortedHistory.map((row) => (
                  <tr key={row.sourceKey} className="border-t border-[var(--line)]">
                    <td data-col="when" className="px-3 py-2 text-[var(--muted)]">{formatPaidAt(row.paidAt)}</td>
                    <td data-col="who" className="px-3 py-2">{row.payeeName}</td>
                    <td data-col="kind" className="px-3 py-2">{KIND_LABEL[row.kind] || row.kind}</td>
                    <td data-col="detail" className="px-3 py-2 text-[var(--muted)]">{row.detail || "—"}</td>
                    <td data-col="amount" className="px-3 py-2 text-right">
                      <input
                        key={`${row.sourceKey}:${row.amount}`}
                        type="number"
                        min={0}
                        className="field w-28 text-right"
                        defaultValue={row.amount}
                        disabled={busy}
                        onBlur={(event) => {
                          const next = Math.max(0, Number(event.target.value) || 0);
                          if (next !== row.amount) void editAmount(row.sourceKey, next);
                        }}
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      {canDeleteHistory ? (
                        <div className="flex flex-col items-end gap-1">
                          <button
                            type="button"
                            className="text-xs text-[var(--accent)]"
                            disabled={busy}
                            onClick={() => void unpayHistory(row.sourceKey)}
                          >
                            Отменить
                          </button>
                          <button
                            type="button"
                            className="text-xs text-[var(--muted)]"
                            disabled={busy}
                            onClick={() => void removeHistory(row.sourceKey)}
                          >
                            Списать
                          </button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableColumns>
        )
      ) : null}

      {payAsk ? (
        <div
          className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 sm:items-center"
          onClick={() => setPayAsk(null)}
        >
          <form
            className="w-full max-w-sm space-y-3 rounded-t-xl bg-[var(--panel)] p-4 sm:rounded-xl"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault();
              const issued = Math.max(0, Number(payAsk.amount) || 0);
              const key = payAsk.sourceKey;
              setPayAsk(null);
              void mark([key], true, issued);
            }}
          >
            <p className="text-sm font-medium">Сколько выдано</p>
            <p className="text-xs text-[var(--muted)]">{payAsk.name}</p>
            <input
              type="number"
              min={0}
              required
              autoFocus
              className="field w-full"
              value={payAsk.amount}
              onChange={(event) =>
                setPayAsk((prev) => (prev ? { ...prev, amount: event.target.value } : prev))
              }
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="rounded-lg bg-[var(--solid)] px-3 py-2 text-sm text-[var(--on-solid)]"
                disabled={busy}
              >
                Выдать
              </button>
              <button type="button" className="text-sm text-[var(--muted)]" onClick={() => setPayAsk(null)}>
                Отмена
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}

function Kpi({
  label,
  value,
  signed = false,
  accent = false,
}: {
  label: string;
  value: number;
  signed?: boolean;
  accent?: boolean;
}) {
  const text = signed && value < 0 ? `−${formatMoney(Math.abs(value))}` : formatMoney(value);
  return (
    <div className="rounded-xl border border-[var(--line)] px-3 py-2">
      <p className="ui-label">{label}</p>
      <p className={`mt-1 text-lg tabular-nums ${accent ? "text-[var(--accent-deep)]" : ""}`}>{text}</p>
    </div>
  );
}

function EventsTable({
  rows,
  busy,
  onPatch,
}: {
  rows: Array<EventRow & { tone: EventPayTone }>;
  busy: boolean;
  onPatch: (
    id: string,
    data: { paid?: boolean; invoiceSent?: boolean; paymentComment?: string },
  ) => void;
}) {
  if (rows.length === 0) return <EmptyState title="Нет подтверждённых мероприятий" />;
  return (
    <TableColumns
      tableId="payouts.events"
      className="data-table-shell overflow-x-auto rounded-xl border border-[var(--line)]"
    >
      <table className="data-table w-full text-left text-sm">
        <thead className="bg-[var(--table-head)] text-caption text-[var(--muted)] font-medium">
          <tr>
            <th data-col="number" data-label="№" className="px-3 py-2">№</th>
            <th data-col="event" data-label="Мероприятие" className="px-3 py-2">Мероприятие</th>
            <th data-col="date" data-label="Дата" className="px-3 py-2">Дата</th>
            <th data-col="client" data-label="Клиент" className="px-3 py-2">Клиент</th>
            <th data-col="manager" data-label="Менеджер" className="px-3 py-2">Менеджер</th>
            <th data-col="status" data-label="Статус" className="px-3 py-2">Статус</th>
            <th data-col="pay" data-label="Оплата" className="px-3 py-2">Оплата</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              className={`border-t border-[var(--line)] ${
                row.tone === "red"
                  ? "bg-[var(--danger)]/15"
                  : row.tone === "yellow"
                    ? "bg-[var(--warning)]/15"
                    : ""
              }`}
            >
              <td data-col="number" className="px-3 py-2 tabular-nums">{row.proposalNumber}</td>
              <td data-col="event" className="px-3 py-2">
                <Link href={`/quotes/${row.id}`} className="hover:text-[var(--accent)]">
                  {row.eventName || "Без названия"}
                </Link>
              </td>
              <td data-col="date" className="px-3 py-2 text-[var(--muted)]">{row.date || "—"}</td>
              <td data-col="client" className="px-3 py-2">{row.client || "—"}</td>
              <td data-col="manager" className="px-3 py-2 text-[var(--muted)]">{row.managerName}</td>
              <td data-col="status" className="px-3 py-2">
                {row.lifecycle === "CONFIRMED" || row.lifecycle === "COMPLETED" ? (
                  <StatusBadge status={row.lifecycle as LifecycleStatus} />
                ) : (
                  row.lifecycle
                )}
              </td>
              <td data-col="pay" className="px-3 py-2">
                <PaymentFlags
                  invoiceSent={row.invoiceSent}
                  paid={row.paid}
                  paymentComment={row.paymentComment}
                  disabled={busy}
                  onChange={(data) => onPatch(row.id, data)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableColumns>
  );
}

function QueueTable({
  rows,
  empty,
  busy,
  onPay,
  memoryKey,
}: {
  rows: QueueRow[];
  empty: string;
  busy: boolean;
  onPay: (row: QueueRow) => void;
  memoryKey: string;
}) {
  const { sorted, sort, onSort } = useTableSort(rows, queueSortValue, memoryKey);
  if (rows.length === 0) return <EmptyState title={empty} />;
  return (
    <TableColumns tableId={memoryKey} className="data-table-shell overflow-x-auto rounded-xl border border-[var(--line)]">
      <table className="data-table w-full text-left text-sm">
        <thead className="bg-[var(--table-head)] text-caption text-[var(--muted)] font-medium">
          <tr>
            <SortableTh label="Кому" sortKey="name" state={sort} onSort={onSort} className="px-3 py-2" />
            <SortableTh label="Мероприятие" sortKey="event" state={sort} onSort={onSort} className="px-3 py-2" />
            <SortableTh label="Период" sortKey="period" state={sort} onSort={onSort} className="px-3 py-2" />
            <SortableTh label="Сумма" sortKey="amount" state={sort} onSort={onSort} className="px-3 py-2" align="right" />
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={row.sourceKey} className="border-t border-[var(--line)]">
              <td data-col="name" className="px-3 py-2">{row.payeeName}</td>
              <td data-col="event" className="px-3 py-2">
                {row.quoteName || "—"}
                {row.specialtyName ? (
                  <span className="block text-caption text-[var(--muted)]">{row.specialtyName}</span>
                ) : null}
              </td>
              <td data-col="period" className="px-3 py-2 text-[var(--muted)]">
                {formatYearMonthLabel(parseYearMonth(row.periodYm))}
              </td>
              <td data-col="amount" className="px-3 py-2 text-right tabular-nums">{formatMoney(row.amount)}</td>
              <td className="px-3 py-2 text-right">
                <button
                  type="button"
                  className="text-sm text-[var(--accent)]"
                  disabled={busy}
                  onClick={() => onPay(row)}
                >
                  Выдать
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableColumns>
  );
}
