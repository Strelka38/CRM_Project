"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { formatMoney } from "@/lib/format";
import { readViewMemory, writeViewMemory } from "@/lib/view-memory";
import { stripMontageRequestSentence } from "@/lib/staff-note";
import {
  CATALOG_OWNERS,
  normalizeOwners,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import { exportCalculationExcel, ownerShorts } from "@/lib/export/calc-excel";
import { OwnerTagsPicker } from "@/components/OwnerTagsPicker";
import { CalcEstimateTable } from "@/components/CalcEstimateTable";
import { CalcTabs, type CalcTabId } from "@/components/CalcTabs";
import {
  DirectoryAddButton,
  DirectoryCsvMenu,
  DirectoryIconButton,
  IconEdit,
  IconPlusDoc,
  IconSave,
  IconTrash,
  downloadCsvExport,
  uploadCsvImport,
} from "@/components/DirectoryToolbar";
import { Button, Card, PageHeader, StatusBadge, TableColumns } from "@/components/ui";
import type { LifecycleStatus } from "@/components/ui";
import {
  actualByCompany,
  montagePayItems,
  overageByCompany,
  shiftPayItems,
  type FirmMoney,
  staffAssignmentTotal,
} from "@/lib/calc-labor";
import { emptyAmounts, type LineAmountSplit } from "@/lib/quote-calculation";
import {
  formatRentability,
  rentabilityClass,
  rentabilityRatio,
} from "@/lib/rentability";

type ShareRow = { company: CatalogOwnerValue; percent: number };

type ExpensePayee = "NONE" | "RENTAL" | "COMPENSATION";

type ExpenseRow = {
  id?: string;
  name: string;
  amount: number;
  mode: "SHARE" | "AMOUNT";
  company: CatalogOwnerValue | null;
  owners: CatalogOwnerValue[];
  amounts: LineAmountSplit;
  payeeKind: ExpensePayee;
  userId: string | null;
  sortOrder: number;
};

type LineRow = {
  id: string;
  name: string;
  type: string;
  itemKind?: string | null;
  lineTotal: number;
  clientTotal?: number;
  costTotal: number;
  margin: number;
  costSource?: string;
  costOverride: number | null;
  catalogOwners: CatalogOwnerValue[];
  owners: CatalogOwnerValue[];
  ownersCustom: boolean;
  mode: "SHARE" | "AMOUNT";
  amounts: LineAmountSplit;
  hasOverride: boolean;
};

type EstimateBlock = {
  id: string;
  type: string;
  zoneId: string | null;
  zoneName: string;
  zoneActive: boolean;
  name: string;
  title: string | null;
  qty: number | null;
  unitPrice: number | null;
  dayMode: string | null;
  dayCoef: number;
  lineTotal: number;
  isKit: boolean;
};

type AssignmentRow = {
  id: string;
  userId: string;
  userName: string;
  specialtyId: string;
  specialtyName: string;
  kind?: "EVENT" | "MOUNT";
  payMode: "SHIFT" | "HOURLY";
  hours: number | null;
  owners: CatalogOwnerValue[];
  isFreelancer?: boolean;
  basePay: number;
  /** Ставка специальности без override. */
  defaultBase: number;
  /** Своя база на это мероприятие. Пусто — берётся defaultBase. */
  rateOverride: number | null;
  bonus: number;
  montageAmount: number;
  demontageAmount?: number;
  employeeNote?: string;
  employeeReport?: string;
  montageRequest?: number;
  rentalAmount?: number;
  rentalComment?: string;
  pay: number;
};

type AgencyInfo = {
  rate: number;
  percent?: number;
  total: number;
  deductedTotal: number;
  incomeOnlyTotal: number;
  managerOwners: CatalogOwnerValue[];
  byCompany: Array<{
    company: CatalogOwnerValue;
    short: string;
    label: string;
    agency: number;
    deductedFromFirm: boolean;
  }>;
};

type CalculationPayload = {
  id: string;
  proposalNumber: string;
  eventName: string;
  date: string;
  client: string;
  lifecycle: string;
  paid: boolean;
  owner: { id: string; name: string; owners?: CatalogOwnerValue[] };
  agency?: AgencyInfo;
  sharesCustom: boolean;
  shares: ShareRow[];
  expenses: Array<
    Omit<ExpenseRow, "mode" | "owners" | "amounts"> & {
      mode?: "SHARE" | "AMOUNT";
      owners?: CatalogOwnerValue[];
      amounts?: LineAmountSplit;
    }
  >;
  companies: typeof CATALOG_OWNERS;
  estimateBlocks?: EstimateBlock[];
  lineDetails: LineRow[];
  autoExpenses?: Array<{
    name: string;
    amount: number;
    owners: CatalogOwnerValue[];
  }>;
  assignments?: AssignmentRow[];
  calculation: {
    subtotal: number;
    discount: number;
    payable: number;
    expensesTotal: number;
    cogsTotal?: number;
    marginTotal?: number;
    laborTotal?: number;
    montageTotal?: number;
    montageBudget?: number;
    montageActual?: number;
    montageOverage?: number;
    montageSplit?: {
      budget: FirmMoney;
      actual: FirmMoney;
      overage: FirmMoney;
    };
    shiftSplit?: {
      budget: FirmMoney;
      actual: FirmMoney;
      overage: FirmMoney;
    };
    agencyTotal?: number;
    agencyDeductedTotal?: number;
    netTotal: number;
    sharesCustom: boolean;
    unassignedRevenue: number;
    autoShares: ShareRow[];
    agency?: AgencyInfo;
    breakdown: {
      company: CatalogOwnerValue;
      label: string;
      short: string;
      autoPercent: number;
      percent: number;
      revenue: number;
      cogs?: number;
      expenses: number;
      freelanceCost?: number;
      laborCost?: number;
      montageCost?: number;
      agency?: number;
      agencyCost?: number;
      agencyToManagerOnly?: boolean;
      net: number;
    }[];
  };
};

function expensePayload(rows: ExpenseRow[]) {
  return rows.map((e, i) => ({
    ...(e.id ? { id: e.id } : {}),
    name: e.name.trim() || "Расход",
    amount: Math.max(0, Number(e.amount) || 0),
    mode: e.mode,
    company: e.owners.length === 1 ? e.owners[0] : null,
    owners: e.owners,
    amounts: e.amounts,
    payeeKind: e.payeeKind ?? "NONE",
    userId: e.payeeKind && e.payeeKind !== "NONE" ? e.userId : null,
    sortOrder: i,
  }));
}

function assignmentPayload(rows: AssignmentRow[]) {
  return rows.map((a) => ({
    id: a.id,
    bonus: Math.max(0, Number(a.bonus) || 0),
    montageAmount: Math.max(0, Number(a.montageAmount) || 0),
    rateOverride: a.rateOverride,
      employeeNote: stripMontageRequestSentence(a.employeeNote ?? ""),
      employeeReport: stripMontageRequestSentence(a.employeeReport ?? ""),
      montageRequest: Math.max(0, Number(a.montageRequest) || 0),
      rentalAmount: Math.max(0, Number(a.rentalAmount) || 0),
    }));
}

function seedAmounts(
  owners: CatalogOwnerValue[],
  lineTotal: number,
): LineAmountSplit {
  const amounts = emptyAmounts();
  const list = normalizeOwners(owners);
  if (list.length === 0 || lineTotal <= 0) return amounts;
  const base = Math.floor(lineTotal / list.length);
  let left = Math.round(lineTotal);
  list.forEach((c, i) => {
    const v = i === list.length - 1 ? left : base;
    amounts[c] = v;
    left -= v;
  });
  return amounts;
}

function applyPayload(
  json: CalculationPayload,
  setSharesCustom: (v: boolean) => void,
  setShares: (v: ShareRow[]) => void,
  setExpenses: (v: ExpenseRow[]) => void,
  setLines: (v: LineRow[]) => void,
  setAssignments: (v: AssignmentRow[]) => void,
  setEstimateBlocks: (v: EstimateBlock[]) => void,
) {
  setSharesCustom(json.sharesCustom);
  setShares(
    json.sharesCustom
      ? json.shares
      : json.calculation.autoShares.length > 0
        ? json.calculation.autoShares
        : CATALOG_OWNERS.map((o) => ({ company: o.value, percent: 0 })),
  );
  setExpenses(
    json.expenses.map((e, i) => ({
      ...e,
      mode: e.mode ?? "SHARE",
      company: e.company ?? null,
      owners: normalizeOwners(e.owners ?? (e.company ? [e.company] : [])),
      amounts: {
        SHOW_MASTER: e.amounts?.SHOW_MASTER ?? 0,
        DIAKOM: e.amounts?.DIAKOM ?? 0,
        NE_EVENT: e.amounts?.NE_EVENT ?? 0,
      },
      payeeKind: e.payeeKind ?? "NONE",
      userId: e.userId ?? null,
      sortOrder: e.sortOrder ?? i,
    })),
  );
  setLines(
    (json.lineDetails ?? []).map((l) => ({
      ...l,
      costTotal: Number(l.costTotal) || 0,
      margin: Number(l.margin) || 0,
      costOverride: l.costOverride == null ? null : Number(l.costOverride),
      owners: normalizeOwners(l.owners),
      catalogOwners: normalizeOwners(l.catalogOwners),
      amounts: {
        SHOW_MASTER: l.amounts?.SHOW_MASTER ?? 0,
        DIAKOM: l.amounts?.DIAKOM ?? 0,
        NE_EVENT: l.amounts?.NE_EVENT ?? 0,
      },
    })),
  );
  setAssignments(
    (json.assignments ?? []).map((a) => ({
      ...a,
      owners: normalizeOwners(a.owners),
      isFreelancer: Boolean(a.isFreelancer),
      bonus: Math.max(0, Number(a.bonus) || 0),
      montageAmount: Math.max(0, Number(a.montageAmount) || 0),
      demontageAmount: Math.max(0, Number(a.demontageAmount) || 0),
      basePay: Math.max(0, Number(a.basePay) || 0),
      defaultBase: Math.max(0, Number(a.defaultBase) || 0),
      rateOverride:
        a.rateOverride == null || Number.isNaN(Number(a.rateOverride))
          ? null
          : Math.max(0, Number(a.rateOverride)),
      pay: Math.max(0, Number(a.pay) || 0),
      employeeNote: stripMontageRequestSentence(a.employeeNote ?? ""),
      employeeReport: stripMontageRequestSentence(a.employeeReport ?? ""),
      montageRequest: Math.max(0, Number(a.montageRequest) || 0),
      rentalAmount: Math.max(0, Number(a.rentalAmount) || 0),
      rentalComment: a.rentalComment ?? "",
    })),
  );
  setEstimateBlocks(json.estimateBlocks ?? []);
}

/** Колонка по ширине содержимого: лишнее место остаётся у «Сотрудник». */
const fitCol = "w-[1%] whitespace-nowrap px-2 py-2";

export function CalculationEditor({
  quoteId,
  initialTab,
}: {
  quoteId: string;
  initialTab?: CalcTabId;
}) {
  const [data, setData] = useState<CalculationPayload | null>(null);
  const [shares, setShares] = useState<ShareRow[]>([]);
  const [sharesCustom, setSharesCustom] = useState(false);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [lines, setLines] = useState<LineRow[]>([]);
  const [estimateBlocks, setEstimateBlocks] = useState<EstimateBlock[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [staffPeople, setStaffPeople] = useState<
    Array<{ id: string; name: string; email: string }>
  >([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNote, setRefreshNote] = useState("");
  const [exporting, setExporting] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const tabMemoryKey = `calc.tab.${quoteId}`;
  const [tab, setTabState] = useState<CalcTabId>(initialTab ?? "estimate");
  const scrollToStaff = useRef(initialTab === "staff");

  function selectTab(next: CalcTabId) {
    writeViewMemory(tabMemoryKey, next);
    setTabState(next);
  }

  useLayoutEffect(() => {
    if (initialTab) return;
    const stored = readViewMemory<CalcTabId>(tabMemoryKey);
    if (stored === "estimate" || stored === "staff" || stored === "stats") {
      setTabState(stored);
      scrollToStaff.current = stored === "staff";
    }
  }, [initialTab, tabMemoryKey]);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvMessage, setCsvMessage] = useState("");
  const csvFileRef = useRef<HTMLInputElement>(null);
  const csvKindRef = useRef<"lines" | "staff">("lines");
  const { data: session } = useSession();
  const notesKey = `bsg-staff-notes:${session?.user?.id || "local"}`;
  const [hideStaffNotes, setHideStaffNotes] = useState(false);
  const [openReportId, setOpenReportId] = useState<string | null>(null);

  useEffect(() => {
    setHideStaffNotes(window.localStorage.getItem(notesKey) === "1");
  }, [notesKey]);

  useEffect(() => {
    const fromHash = window.location.hash === "#event-staff";
    if (fromHash) {
      selectTab("staff");
      scrollToStaff.current = true;
      return;
    }
    if (initialTab) {
      selectTab(initialTab);
      scrollToStaff.current = initialTab === "staff";
    }
  }, [quoteId, initialTab]);

  useEffect(() => {
    if (!scrollToStaff.current || tab !== "staff" || !data) return;
    const node = document.getElementById("event-staff");
    if (!node) return;
    scrollToStaff.current = false;
    requestAnimationFrame(() => node.scrollIntoView({ block: "start" }));
  }, [tab, data, quoteId]);

  function toggleStaffNotes() {
    setHideStaffNotes((prev) => {
      const next = !prev;
      window.localStorage.setItem(notesKey, next ? "1" : "0");
      return next;
    });
  }

  const load = useCallback(async () => {
    setError("");
    const res = await fetch(`/api/calculations/${quoteId}`);
    if (!res.ok) {
      setError("Не удалось загрузить");
      return false;
    }
    const json: CalculationPayload = await res.json();
    setData(json);
    applyPayload(
      json,
      setSharesCustom,
      setShares,
      setExpenses,
      setLines,
      setAssignments,
      setEstimateBlocks,
    );
    return true;
  }, [quoteId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/users")
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        if (cancelled || !Array.isArray(list)) return;
        setStaffPeople(
          list
            .filter((u) => u && u.active !== false && u.id)
            .map((u) => ({
              id: String(u.id),
              email: String(u.email || ""),
              name:
                [u.lastName, u.firstName, u.patronymic]
                  .map((x) => String(x || "").trim())
                  .filter(Boolean)
                  .join(" ") || String(u.name || "Сотрудник"),
            }))
            .sort((a, b) => a.name.localeCompare(b.name, "ru")),
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const shareSum = useMemo(
    () => shares.reduce((s, x) => s + (Number(x.percent) || 0), 0),
    [shares],
  );

  const localLaborTotal = useMemo(
    () =>
      assignments
        .filter((a) => !a.isFreelancer && a.kind !== "MOUNT")
        .reduce(
          (s, a) => s + a.basePay + Math.max(0, Number(a.bonus) || 0),
          0,
        ),
    [assignments],
  );

  const localMontageTotal = useMemo(
    () =>
      assignments.reduce((s, a) => {
        if (a.kind === "MOUNT") {
          return (
            s +
            a.pay +
            Math.max(0, Number(a.montageAmount) || 0) +
            Math.max(0, Number(a.demontageAmount) || 0)
          );
        }
        if (a.isFreelancer) return s;
        return (
          s +
          Math.max(0, Number(a.montageAmount) || 0) +
          Math.max(0, Number(a.demontageAmount) || 0)
        );
      }, 0),
    [assignments],
  );

  const localStaffPayableTotal = useMemo(
    () => assignments.reduce((s, a) => s + staffAssignmentTotal(a), 0),
    [assignments],
  );

  const localFreelanceTotal = useMemo(
    () =>
      assignments
        .filter((a) => a.isFreelancer)
        .reduce(
          (s, a) =>
            s +
            a.basePay +
            Math.max(0, Number(a.bonus) || 0) +
            Math.max(0, Number(a.montageAmount) || 0) +
            Math.max(0, Number(a.demontageAmount) || 0),
          0,
        ),
    [assignments],
  );

  const localCogsTotal = useMemo(
    () =>
      lines.reduce(
        (s, l) =>
          s + Math.max(0, l.costOverride != null ? l.costOverride : l.costTotal),
        0,
      ),
    [lines],
  );

  const costPositions = useMemo(() => {
    return lines.flatMap((l) => {
      const passthrough =
        l.costSource === "passthrough" && l.costOverride == null;
      if (passthrough) return [];
      const cost = Math.round(
        Math.max(0, l.costOverride != null ? l.costOverride : l.costTotal),
      );
      if (cost <= 0) return [];
      const client = Math.round(Math.max(0, Number(l.lineTotal) || 0));
      const owners =
        l.mode === "AMOUNT"
          ? CATALOG_OWNERS.map((o) => o.value).filter(
              (company) => (l.amounts[company] || 0) > 0,
            )
          : l.owners;
      return [
        {
          id: l.id,
          name: l.name || "Позиция",
          cost,
          diff: client - cost,
          owners,
        },
      ];
    });
  }, [lines]);

  async function save(next?: {
    sharesCustom?: boolean;
    shares?: ShareRow[];
    expenses?: ExpenseRow[];
    lines?: LineRow[];
    assignments?: AssignmentRow[];
  }) {
    setSaving(true);
    setError("");
    const body: Record<string, unknown> = {};

    // Отправляем только изменённые блоки — иначе сохранение премий ломает доли
    if (next?.sharesCustom !== undefined || next?.shares !== undefined) {
      body.sharesCustom = next.sharesCustom ?? sharesCustom;
      body.shares = next.shares ?? shares;
    }
    if (next?.expenses !== undefined) {
      body.expenses = expensePayload(next.expenses);
    }
    if (next?.lines !== undefined) {
      body.lineOverrides = next.lines.map((l) => ({
        blockId: l.id,
        mode: l.mode,
        ownersCustom: l.ownersCustom,
        owners: l.owners,
        amounts: l.amounts,
        costOverride: l.costOverride,
      }));
    }
    if (next?.assignments !== undefined) {
      body.assignmentPay = assignmentPayload(next.assignments);
    }

    // Полное сохранение (кнопки без next.*) — все блоки
    if (
      next?.sharesCustom === undefined &&
      next?.shares === undefined &&
      next?.expenses === undefined &&
      next?.lines === undefined &&
      next?.assignments === undefined
    ) {
      body.sharesCustom = sharesCustom;
      if (sharesCustom) body.shares = shares;
      body.expenses = expensePayload(expenses);
      body.lineOverrides = lines.map((l) => ({
        blockId: l.id,
        mode: l.mode,
        ownersCustom: l.ownersCustom,
        owners: l.owners,
        amounts: l.amounts,
        costOverride: l.costOverride,
      }));
      body.assignmentPay = assignmentPayload(assignments);
    }

    const res = await fetch(`/api/calculations/${quoteId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setSaving(false);
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      setError(
        typeof err?.error === "string" ? err.error : "Не удалось сохранить",
      );
      return;
    }
    const json: CalculationPayload = await res.json();
    setData(json);
    applyPayload(
      json,
      setSharesCustom,
      setShares,
      setExpenses,
      setLines,
      setAssignments,
      setEstimateBlocks,
    );
    setSavedAt(new Date().toLocaleTimeString("ru-RU"));
  }

  function setAssignmentRate(id: string, rateOverride: number | null) {
    setAssignments((prev) =>
      prev.map((a) => {
        if (a.id !== id) return a;
        const basePay =
          rateOverride == null ? a.defaultBase : Math.max(0, rateOverride);
        return {
          ...a,
          rateOverride,
          basePay,
          pay: basePay + Math.max(0, Number(a.bonus) || 0),
        };
      }),
    );
  }

  function setAssignmentBonus(id: string, bonus: number) {
    setAssignments((prev) =>
      prev.map((a) =>
        a.id === id
          ? {
              ...a,
              bonus: Math.max(0, bonus),
              pay: a.basePay + Math.max(0, bonus),
            }
          : a,
      ),
    );
  }

  function setAssignmentMontage(id: string, montageAmount: number) {
    setAssignments((prev) =>
      prev.map((a) =>
        a.id === id
          ? { ...a, montageAmount: Math.max(0, montageAmount) }
          : a,
      ),
    );
  }

  function updateShare(company: CatalogOwnerValue, percent: number) {
    setShares((prev) => {
      const exists = prev.some((s) => s.company === company);
      if (exists) {
        return prev.map((s) =>
          s.company === company ? { ...s, percent } : s,
        );
      }
      return [...prev, { company, percent }];
    });
  }

  function enableCustomShares() {
    const nextShares = data?.calculation.autoShares.length
      ? data.calculation.autoShares
      : CATALOG_OWNERS.map((o) => ({
          company: o.value,
          percent: Math.round((100 / 3) * 100) / 100,
        }));
    setSharesCustom(true);
    setShares(nextShares);
    void save({ sharesCustom: true, shares: nextShares });
  }

  function resetAutoShares() {
    setSharesCustom(false);
    void save({ sharesCustom: false, shares: [] });
  }

  function setLineOwnersFixed(id: string, owners: CatalogOwnerValue[]) {
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== id) return l;
        const nextOwners = normalizeOwners(owners);
        return {
          ...l,
          owners: nextOwners,
          ownersCustom: true,
          amounts:
            l.mode === "AMOUNT"
              ? seedAmounts(nextOwners, l.lineTotal)
              : l.amounts,
        };
      }),
    );
  }

  function setLineMode(id: string, mode: "SHARE" | "AMOUNT") {
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== id) return l;
        if (mode === "AMOUNT") {
          return {
            ...l,
            mode,
            ownersCustom: l.ownersCustom || l.owners.length > 0,
            amounts: seedAmounts(
              l.owners.length ? l.owners : l.catalogOwners,
              l.lineTotal,
            ),
          };
        }
        return { ...l, mode };
      }),
    );
  }

  function setLineAmount(
    id: string,
    company: CatalogOwnerValue,
    value: number,
  ) {
    setLines((prev) =>
      prev.map((l) =>
        l.id === id
          ? {
              ...l,
              mode: "AMOUNT",
              amounts: {
                ...l.amounts,
                [company]: Math.max(0, Number(value) || 0),
              },
            }
          : l,
      ),
    );
  }

  function setLineCost(id: string, value: number | null) {
    setLines((prev) =>
      prev.map((l) =>
        l.id === id
          ? {
              ...l,
              costOverride: value == null ? null : Math.max(0, value),
              margin: Math.max(
                0,
                l.lineTotal - (value == null ? l.costTotal : Math.max(0, value)),
              ),
            }
          : l,
      ),
    );
  }

  function resetLineToCatalog(id: string) {
    setLines((prev) =>
      prev.map((l) =>
        l.id === id
          ? {
              ...l,
              mode: "SHARE",
              ownersCustom: false,
              owners: l.catalogOwners,
              amounts: seedAmounts(l.catalogOwners, l.lineTotal),
              costOverride: null,
            }
          : l,
      ),
    );
  }

  async function exportCsv(kind: "lines" | "staff" | "stats") {
    setCsvBusy(true);
    setCsvMessage("");
    try {
      const msg = await downloadCsvExport(
        `/api/calculations/${quoteId}/csv?kind=${kind}`,
      );
      setCsvMessage(msg);
    } catch (e) {
      setCsvMessage(e instanceof Error ? e.message : "Ошибка CSV");
    } finally {
      setCsvBusy(false);
    }
  }

  function pickCsv(kind: "lines" | "staff") {
    csvKindRef.current = kind;
    csvFileRef.current?.click();
  }

  async function onCsvFile(file: File) {
    setCsvBusy(true);
    setCsvMessage("");
    try {
      const kind = csvKindRef.current;
      const msg = await uploadCsvImport(
        `/api/calculations/${quoteId}/csv?kind=${kind}`,
        file,
      );
      setCsvMessage(msg);
      await load();
    } catch (e) {
      setCsvMessage(e instanceof Error ? e.message : "Ошибка импорта");
    } finally {
      setCsvBusy(false);
    }
  }

  if (!data && !error) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 text-[var(--muted)]">
        Загрузка…
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 text-[var(--danger)]">{error}</div>
    );
  }

  const calc = data.calculation;
  const extraOnly = expenses.reduce(
    (s, e) => s + Math.max(0, Number(e.amount) || 0),
    0,
  );
  const displayLaborTotal =
    assignments.length > 0 ? localLaborTotal : (calc.laborTotal ?? 0);
  const displayMontageTotal =
    assignments.length > 0 ? localMontageTotal : (calc.montageTotal ?? 0);
  const displayCogs = lines.length > 0 ? localCogsTotal : (calc.cogsTotal ?? 0);
  const displayFreelance =
    assignments.length > 0
      ? localFreelanceTotal
      : (data.autoExpenses ?? []).reduce((s, e) => s + e.amount, 0);
  const agencyInfo = data.agency ?? calc.agency;
  const displayAgencyDeducted = agencyInfo?.deductedTotal ?? 0;
  const displayAgencyTotal = agencyInfo?.total ?? 0;
  const displayMargin = Math.round(calc.payable - displayCogs);
  const displayNetTotal = Math.round(
    calc.payable -
      displayCogs -
      extraOnly -
      displayFreelance -
      displayLaborTotal -
      displayMontageTotal -
      displayAgencyDeducted,
  );
  const projectExpenses =
    displayCogs +
    extraOnly +
    displayFreelance +
    displayLaborTotal +
    displayMontageTotal +
    displayAgencyTotal;
  const projectRentability = rentabilityRatio(displayMargin, projectExpenses);

  async function refreshFromQuote() {
    setRefreshing(true);
    setRefreshNote("");
    try {
      const ok = await load();
      if (ok) {
        setRefreshNote(
          "Смета подтянута. Сохранённые владельцы и закуп остались на своих строках.",
        );
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function downloadExcel() {
    if (!data) return;
    setExporting(true);
    try {
      await exportCalculationExcel({
        proposalNumber: data.proposalNumber,
        eventName: data.eventName,
        date: data.date,
        client: data.client,
        ownerName: data.owner.name,
        payable: calc.payable,
        cogsTotal: displayCogs,
        marginTotal: displayMargin,
        extraTotal: extraOnly,
        freelanceTotal: displayFreelance,
        laborTotal: displayLaborTotal,
        montageTotal: displayMontageTotal,
        agencyTotal: displayAgencyTotal,
        netTotal: displayNetTotal,
        lines: lines.map((l) => ({
          name: l.name,
          client: l.lineTotal,
          cost: l.costOverride != null ? l.costOverride : l.costTotal,
          margin: Math.max(
            0,
            l.lineTotal -
              (l.costOverride != null ? l.costOverride : l.costTotal),
          ),
          owners: ownerShorts(l.owners.length ? l.owners : l.catalogOwners),
        })),
        autoExpenses: data.autoExpenses ?? [],
        extras: expenses.map((e) => ({
          name: e.name || "Расход",
          amount: e.amount,
        })),
        specialists: assignments.map((a) => ({
          name: a.userName,
          specialty: a.specialtyName,
          freelancer: Boolean(a.isFreelancer),
          pay: a.pay,
          montage: a.montageAmount,
        })),
        breakdown: (calc.breakdown ?? []).map((b) => ({
          short: b.short,
          label: b.label,
          revenue: b.revenue,
          cogs: b.cogs ?? 0,
          expenses: b.expenses,
          labor: b.laborCost ?? 0,
          montage: b.montageCost ?? 0,
          agency: b.agency ?? 0,
          net: b.net,
        })),
      });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="w-full min-w-0 px-2 py-3 md:px-3">
      <PageHeader
        title={`Калькуляция №${data.proposalNumber}`}
        subtitle={`${data.eventName || "Без названия"} · ${data.client || "—"} · ${data.date || "без даты"}`}
        actions={
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              disabled={refreshing || saving}
              onClick={() => void refreshFromQuote()}
            >
              {refreshing ? "Обновление…" : "Обновить из сметы"}
            </Button>
            <DirectoryIconButton
              title={exporting ? "Excel…" : "Excel"}
              disabled={exporting}
              onClick={() => void downloadExcel()}
            >
              <IconExcel />
            </DirectoryIconButton>
            <DirectoryIconButton
              title="Открыть смету"
              href={`/quotes/${data.id}`}
            >
              <IconPlusDoc />
            </DirectoryIconButton>
            <DirectoryIconButton title="К списку" href="/calculations">
              <IconBack />
            </DirectoryIconButton>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <StatusBadge status={data.lifecycle as LifecycleStatus} />
        <span className="text-[var(--muted)]">Менеджер: {data.owner.name}</span>
        {data.paid && (
          <span className="text-xs text-[var(--muted)]">оплачено</span>
        )}
        {savedAt && (
          <span className="text-xs text-[var(--muted)]">
            сохранено в {savedAt}
          </span>
        )}
        {saving && (
          <span className="text-xs text-[var(--muted)]">сохранение…</span>
        )}
        {refreshNote && (
          <span className="text-xs text-[var(--muted)]">{refreshNote}</span>
        )}
      </div>

      {error && <p className="mb-4 text-sm text-[var(--danger)]">{error}</p>}

      <input
        ref={csvFileRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void onCsvFile(file);
        }}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-9">
        <Stat label="Сумма КП" value={formatMoney(calc.payable)} />
        <Stat label="Выручка (маржа)" value={formatMoney(displayMargin)} />
        <Stat label="Закуп" value={formatMoney(displayCogs)} />
        <Stat
          label="Доп. расходы"
          value={formatMoney(extraOnly + displayFreelance)}
        />
        <Stat label="ЗП штат" value={formatMoney(displayLaborTotal)} />
        <Stat label="Монтажные" value={formatMoney(displayMontageTotal)} />
        <Stat
          label="Агентские"
          value={formatMoney(displayAgencyTotal)}
        />
        <Stat
          label="Нетто"
          value={formatMoney(displayNetTotal)}
          accent={displayNetTotal >= 0}
          danger={displayNetTotal < 0}
        />
        <Stat
          label="Рентабельность"
          value={formatRentability(projectRentability)}
          valueClassName={rentabilityClass(projectRentability)}
          title="Выручка ÷ закуп, доп. расходы, ЗП, монтажные и агентские"
        />
      </div>

      <CalcTabs active={tab} onSelect={selectTab} />

      {tab === "estimate" ? (
        <div className="pt-4">
          <CalcEstimateTable
            blocks={estimateBlocks}
            lines={lines}
            saving={saving}
            csvBusy={csvBusy}
            csvMessage={tab === "estimate" ? csvMessage : ""}
            onSave={() => void save({ lines })}
            onExportCsv={() => void exportCsv("lines")}
            onImportCsv={() => pickCsv("lines")}
            onSetLineMode={setLineMode}
            onSetLineOwners={setLineOwnersFixed}
            onSetLineAmount={setLineAmount}
            onSetLineCost={setLineCost}
            onResetLine={resetLineToCatalog}
          />
        </div>
      ) : null}

      {tab === "staff" ? (
        <div className="space-y-3 pt-4">
      <section
        id="event-staff"
        className="scroll-mt-[calc(var(--app-topbar-height)+0.75rem)] space-y-3"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-medium">Сотрудники на мероприятии</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Участники шоу — в ЗП. Монтажники — в факт пусконаладки. Перерасход
              режет маржу конторы, выручку не раздувает. Пустое поле базы —
              ставка специальности; введённое число заменяет её только на этом
              мероприятии.
            </p>
          </div>
          <div className="flex items-center gap-1">
            <DirectoryCsvMenu
              busy={csvBusy}
              onExport={() => void exportCsv("staff")}
              onImport={() => pickCsv("staff")}
            />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={toggleStaffNotes}
            >
              {hideStaffNotes ? "Показать комментарии" : "Скрыть комментарии"}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving || assignments.length === 0}
              onClick={() => void save({ assignments })}
            >
              <IconSave />
              Сохранить базу и премии
            </Button>
          </div>
        </div>
        {csvMessage && tab === "staff" ? (
          <p className="text-xs text-[var(--muted)]">{csvMessage}</p>
        ) : null}
        <Card>
          <StaffBudgetBar
            calculation={data?.calculation}
            assignments={assignments}
          />
          {assignments.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-[var(--muted)]">
              На смете никто не назначен — добавьте сотрудников в редакторе КП
            </p>
          ) : (
            <TableColumns tableId="calc.staff" className="data-table-shell">
              <table className="data-table data-table--editable w-full text-left text-sm">
                <thead className="bg-[var(--table-head)] text-caption uppercase tracking-wider text-[var(--muted)]">
                  <tr>
                    <th data-col="person" data-label="Сотрудник" className="px-3 py-3">Сотрудник</th>
                    <th data-col="kind" data-label="Тип" className={fitCol}>Тип</th>
                    <th data-col="firm" data-label="Фирма" className={fitCol}>Фирма</th>
                    <th data-col="role" data-label="Должность" className={fitCol}>Должность</th>
                    <th data-col="mode" data-label="Режим" className={fitCol}>Режим</th>
                    <th data-col="base" data-label="База" className={`${fitCol} text-right`}>База</th>
                    <th data-col="bonus" data-label="Премия" className={`${fitCol} text-right`}>Премия</th>
                    <th data-col="mount" data-label="Монтажные" className={`${fitCol} text-right`}>Монтажные</th>
                    {assignments.some((a) => (a.rentalAmount ?? 0) > 0) ? (
                      <th data-col="rental" data-label="Аренда" className={`${fitCol} text-right`}>Аренда</th>
                    ) : null}
                    <th data-col="total" data-label="Итого ЗП" className={`${fitCol} text-right`}>Итого ЗП</th>
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((a) => (
                    <tr
                      key={a.id}
                      className="border-t border-[var(--line)]"
                    >
                      <td data-col="person" className="px-4 py-3 font-medium">
                        {a.userName}
                        {a.isFreelancer ? (
                          <span className="ml-2 text-caption text-[var(--muted)]">
                            фриланс
                          </span>
                        ) : null}
                        {hideStaffNotes ? null : (
                          <input
                            className="field mt-1 max-w-[12rem]"
                            placeholder="Комментарий"
                            value={stripMontageRequestSentence(a.employeeNote ?? "")}
                            onChange={(e) =>
                              setAssignments((prev) =>
                                prev.map((row) =>
                                  row.id === a.id
                                    ? { ...row, employeeNote: e.target.value }
                                    : row,
                                ),
                              )
                            }
                          />
                        )}
                        {(a.employeeReport || (a.montageRequest ?? 0) > 0) ? (
                          <button
                            type="button"
                            className="mt-1 block text-left text-caption text-[var(--accent)]"
                            onClick={() =>
                              setOpenReportId((id) => (id === a.id ? null : a.id))
                            }
                          >
                            Табель
                            {(a.montageRequest ?? 0) > 0
                              ? ` · просит ${formatMoney(a.montageRequest ?? 0)}`
                              : ""}
                          </button>
                        ) : null}
                        {openReportId === a.id ? (
                          <p className="mt-1 max-w-[16rem] whitespace-pre-wrap rounded-md border border-[var(--line)] bg-[var(--panel)] px-2 py-1.5 text-xs font-normal">
                            {stripMontageRequestSentence(a.employeeReport || "") ||
                              "Комментария нет"}
                          </p>
                        ) : null}
                        {(a.rentalAmount ?? 0) > 0 ? (
                          <span className="mt-1 block whitespace-pre-wrap break-words text-caption font-normal text-success">
                            аренда {formatMoney(a.rentalAmount ?? 0)}
                            {a.rentalComment ? ` · ${a.rentalComment}` : ""}
                          </span>
                        ) : null}
                      </td>
                      <td data-col="kind" className={`${fitCol} text-xs text-[var(--muted)]`}>
                        {a.kind === "MOUNT" ? "монтаж" : "шоу"}
                      </td>
                      <td data-col="firm" className={fitCol}>
                        <span className="inline-flex flex-wrap gap-0.5">
                          {normalizeOwners(a.owners).length === 0 ? (
                            <span className="text-[var(--muted)]">—</span>
                          ) : (
                            CATALOG_OWNERS.filter((o) =>
                              a.owners.includes(o.value),
                            ).map((o) => (
                              <span
                                key={o.value}
                                title={o.label}
                                className="rounded border border-[var(--solid)] bg-[var(--solid)] px-1.5 py-0.5 text-caption font-medium uppercase text-[var(--on-solid)]"
                              >
                                {o.short}
                              </span>
                            ))
                          )}
                        </span>
                      </td>
                      <td data-col="role" className={fitCol}>{a.specialtyName}</td>
                      <td data-col="mode" className={`${fitCol} text-[var(--muted)]`}>
                        {a.payMode === "HOURLY"
                          ? `${a.hours ?? 0} ч`
                          : "Смена"}
                      </td>
                      <td className={`${fitCol} text-right`}>
                        <input
                          type="number"
                          min={0}
                          className="field !w-[5.25rem] text-right"
                          value={a.rateOverride == null ? "" : a.rateOverride}
                          placeholder={String(a.defaultBase)}
                          title="Пусто — ставка специальности. Число действует только на этом мероприятии."
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            if (raw === "") {
                              setAssignmentRate(a.id, null);
                              return;
                            }
                            const n = Number(raw);
                            if (!Number.isFinite(n) || n < 0) return;
                            setAssignmentRate(a.id, n);
                          }}
                        />
                      </td>
                      <td className={`${fitCol} text-right`}>
                        <input
                          type="number"
                          min={0}
                          className="field !w-[5.25rem] text-right"
                          value={a.bonus || ""}
                          placeholder="0"
                          onChange={(e) =>
                            setAssignmentBonus(
                              a.id,
                              Number(e.target.value) || 0,
                            )
                          }
                        />
                      </td>
                      <td className={`${fitCol} text-right`}>
                        <input
                          type="number"
                          min={0}
                          className="field !w-[5.25rem] text-right"
                          value={a.montageAmount || ""}
                          placeholder="0"
                          title="Монтажные по факту"
                          onChange={(e) =>
                            setAssignmentMontage(
                              a.id,
                              Number(e.target.value) || 0,
                            )
                          }
                        />
                        {(a.demontageAmount ?? 0) > 0 ? (
                          <span className="mt-1 block text-caption text-[var(--muted)]">
                            демонтаж {formatMoney(a.demontageAmount ?? 0)}
                          </span>
                        ) : null}
                      </td>
                      {assignments.some((row) => (row.rentalAmount ?? 0) > 0) ? (
                        <td
                          className={`${fitCol} text-right tabular-nums text-success`}
                          title={a.rentalComment || undefined}
                        >
                          {(a.rentalAmount ?? 0) > 0
                            ? formatMoney(a.rentalAmount ?? 0)
                            : "—"}
                        </td>
                      ) : null}
                      <td className={`${fitCol} text-right font-medium tabular-nums`}>
                        {formatMoney(staffAssignmentTotal(a))}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-[var(--ink)]/20 bg-[var(--selected)]/30">
                    <td className="px-4 py-3 font-medium" colSpan={6}>
                      Итого
                    </td>
                    <td className={`${fitCol} text-right tabular-nums text-[var(--muted)]`}>
                      ЗП {formatMoney(localLaborTotal)}
                    </td>
                    <td className={`${fitCol} text-right font-medium tabular-nums`}>
                      {formatMoney(localMontageTotal)}
                    </td>
                    {assignments.some((a) => (a.rentalAmount ?? 0) > 0) ? (
                      <td className={`${fitCol} text-right tabular-nums text-success`}>
                        {formatMoney(
                          [...new Map(
                            assignments
                              .filter((a) => a.userId)
                              .map((a) => [a.userId, a.rentalAmount ?? 0]),
                          ).values()].reduce((s, n) => s + n, 0),
                        )}
                      </td>
                    ) : null}
                    <td className={`${fitCol} text-right font-display text-lg tabular-nums`}>
                      {formatMoney(localStaffPayableTotal)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </TableColumns>
          )}
        </Card>
      </section>
        </div>
      ) : null}

      {tab === "stats" ? (
        <div className="space-y-6 pt-4">
          <div className="flex items-center justify-end">
            <DirectoryCsvMenu
              busy={csvBusy}
              onExport={() => void exportCsv("stats")}
            />
          </div>
          {csvMessage && tab === "stats" ? (
            <p className="-mt-4 text-xs text-[var(--muted)]">{csvMessage}</p>
          ) : null}

          {agencyInfo ? (
            <Card className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-medium">
                    Агентские менеджера · {data.owner.name}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--muted)]">
                    {(agencyInfo.percent ?? agencyInfo.rate * 100).toLocaleString(
                      "ru-RU",
                    )}
                    %. С фирм менеджера — от (выручка − расходы − ЗП −
                    монтажные), с остальных — от выручки. С фирм менеджера (
                    {agencyInfo.managerOwners.length
                      ? agencyInfo.managerOwners
                          .map(
                            (o) =>
                              CATALOG_OWNERS.find((c) => c.value === o)?.short ??
                              o,
                          )
                          .join(", ")
                      : "не указаны"}
                    ) списываются в калькуляции; с остальных — только в ЗП
                    менеджера.
                  </p>
                </div>
                <p className="text-2xl font-medium tabular-nums text-[var(--accent-deep)]">
                  {formatMoney(agencyInfo.total)}
                </p>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {agencyInfo.byCompany.map((a) => (
                  <div
                    key={a.company}
                    className="rounded-lg border border-[var(--line)] bg-[var(--panel-muted)] p-3"
                  >
                    <p className="text-xs uppercase tracking-[0.15em] text-[var(--muted)]">
                      Аг. {a.short} · {a.label}
                    </p>
                    <p className="mt-1 text-xl font-medium tabular-nums">
                      {formatMoney(a.agency)}
                    </p>
                    <p className="mt-1 text-caption text-[var(--muted)]">
                      {a.agency <= 0
                        ? "нет базы"
                        : a.deductedFromFirm
                          ? "списано с фирмы в калькуляции"
                          : "в ЗП менеджера, без расхода фирмы"}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}

          <section className="space-y-3">
            <div>
              <h2 className="text-lg font-medium">Расходы по сотрудникам</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Подробная разбивка базы, премий и монтажных. Выгрузка — иконка
                CSV сверху.
              </p>
            </div>
            <Card>
              {assignments.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-[var(--muted)]">
                  Нет назначений
                </p>
              ) : (
                <TableColumns tableId="calc.staffStats" className="data-table-shell">
                  <table className="data-table w-full text-left text-sm">
                    <thead className="bg-[var(--table-head)] text-caption uppercase tracking-wider text-[var(--muted)]">
                      <tr>
                        <th data-col="person" data-label="Сотрудник" className="px-3 py-3">Сотрудник</th>
                        <th data-col="kind" data-label="Тип" className={fitCol}>Тип</th>
                        <th data-col="role" data-label="Должность" className={fitCol}>Должность</th>
                        <th data-col="firm" data-label="Фирма" className={fitCol}>Фирма</th>
                        <th data-col="base" data-label="База" className={`${fitCol} text-right`}>База</th>
                        <th data-col="bonus" data-label="Премия" className={`${fitCol} text-right`}>Премия</th>
                        <th data-col="mount" data-label="Монтажные" className={`${fitCol} text-right`}>Монтажные</th>
                        <th data-col="total" data-label="Итого" className={`${fitCol} text-right`}>Итого</th>
                        <th data-col="pct" data-label="% ЗП" className={`${fitCol} text-right`}>% ЗП</th>
                      </tr>
                    </thead>
                    <tbody>
                      {assignments.map((a) => {
                        const laborPay = a.basePay + (Number(a.bonus) || 0);
                        const totalPay = staffAssignmentTotal(a);
                        const pct =
                          localLaborTotal > 0
                            ? Math.round((laborPay / localLaborTotal) * 1000) / 10
                            : 0;
                        return (
                          <tr
                            key={`stat-${a.id}`}
                            className="border-t border-[var(--line)]"
                          >
                            <td data-col="person" className="px-4 py-3 font-medium">
                              {a.userName}
                              {a.isFreelancer ? (
                                <span className="ml-2 text-caption text-[var(--muted)]">
                                  фриланс
                                </span>
                              ) : null}
                            </td>
                            <td data-col="kind" className={`${fitCol} text-xs text-[var(--muted)]`}>
                              {a.kind === "MOUNT" ? "монтаж" : "шоу"}
                            </td>
                            <td data-col="role" className={fitCol}>{a.specialtyName}</td>
                            <td data-col="firm" className={fitCol}>
                              {normalizeOwners(a.owners).length === 0 ? (
                                <span className="text-[var(--muted)]">—</span>
                              ) : (
                                CATALOG_OWNERS.filter((o) =>
                                  a.owners.includes(o.value),
                                )
                                  .map((o) => o.short)
                                  .join(" · ")
                              )}
                            </td>
                            <td data-col="base" className={`${fitCol} text-right tabular-nums`}>
                              {formatMoney(a.basePay)}
                            </td>
                            <td data-col="bonus" className={`${fitCol} text-right tabular-nums`}>
                              {formatMoney(a.bonus)}
                            </td>
                            <td data-col="mount" className={`${fitCol} text-right tabular-nums`}>
                              {formatMoney(a.montageAmount)}
                              {(a.demontageAmount ?? 0) > 0 ? (
                                <span className="block text-caption text-[var(--muted)]">
                                  демонтаж {formatMoney(a.demontageAmount ?? 0)}
                                </span>
                              ) : null}
                            </td>
                            <td data-col="total" className={`${fitCol} text-right font-medium tabular-nums`}>
                              {formatMoney(totalPay)}
                            </td>
                            <td data-col="pct" className={`${fitCol} text-right tabular-nums text-[var(--muted)]`}>
                              {a.kind === "MOUNT" || a.isFreelancer
                                ? "—"
                                : `${pct} %`}
                            </td>
                          </tr>
                        );
                      })}
                      <tr className="border-t-2 border-[var(--ink)]/20 bg-[var(--selected)]/30">
                        <td className="px-4 py-3 font-medium" colSpan={4}>
                          Итого
                        </td>
                        <td className={`${fitCol} text-right tabular-nums`}>
                          {formatMoney(
                            assignments.reduce((s, a) => s + a.basePay, 0),
                          )}
                        </td>
                        <td className={`${fitCol} text-right tabular-nums`}>
                          {formatMoney(
                            assignments.reduce(
                              (s, a) => s + (Number(a.bonus) || 0),
                              0,
                            ),
                          )}
                        </td>
                        <td className={`${fitCol} text-right tabular-nums`}>
                          {formatMoney(localMontageTotal)}
                        </td>
                        <td className={`${fitCol} text-right font-medium tabular-nums`}>
                          {formatMoney(localStaffPayableTotal)}
                        </td>
                        <td className={fitCol} />
                      </tr>
                    </tbody>
                  </table>
                </TableColumns>
              )}
            </Card>
          </section>

      <section className="mb-6 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-medium">Доли компаний (сводка)</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Считается из строк выше. Можно задать общие доли вручную — они
              перераспределят только долевые строки; натуральные суммы не
              трогаются.
            </p>
          </div>
          <div className="flex items-center gap-1">
            {!sharesCustom ? (
              <DirectoryIconButton
                title="Редактировать доли"
                onClick={enableCustomShares}
                className="text-[var(--ink)]"
              >
                <IconEdit />
              </DirectoryIconButton>
            ) : (
              <>
                <DirectoryIconButton
                  title="Сбросить на авто"
                  onClick={resetAutoShares}
                >
                  <IconReset />
                </DirectoryIconButton>
                <DirectoryIconButton
                  title="Сохранить доли"
                  disabled={saving || shareSum <= 0}
                  onClick={() => void save()}
                  className="text-[var(--ink)]"
                >
                  <IconSave />
                </DirectoryIconButton>
              </>
            )}
          </div>
        </div>

        <Card className="p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            {CATALOG_OWNERS.map((c) => {
              const row = shares.find((s) => s.company === c.value);
              const breakdown = calc.breakdown.find(
                (b) => b.company === c.value,
              );
              return (
                <div
                  key={c.value}
                  className="rounded-lg border border-[var(--line)] bg-[var(--panel-muted)] p-3"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-medium">
                      {c.short}{" "}
                      <span className="text-xs font-normal text-[var(--muted)]">
                        {c.label}
                      </span>
                    </p>
                    <p className="flex items-baseline gap-2">
                      <CompanyRentability breakdown={breakdown} />
                      {!sharesCustom && (
                        <span className="text-sm tabular-nums text-[var(--accent-deep)]">
                          {breakdown?.autoPercent ?? 0}%
                        </span>
                      )}
                    </p>
                  </div>
                  {sharesCustom ? (
                    <label className="mt-2 block text-sm">
                      <span className="text-xs text-[var(--muted)]">Доля %</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.01}
                        className="field mt-1"
                        value={row?.percent ?? 0}
                        onChange={(e) =>
                          updateShare(c.value, Number(e.target.value) || 0)
                        }
                      />
                    </label>
                  ) : (
                    <p className="mt-2 text-xs text-[var(--muted)]">
                      из строк сметы
                    </p>
                  )}
                  <div className="mt-3 space-y-1 text-sm">
                    <p>
                      Выручка (маржа):{" "}
                      <span className="tabular-nums">
                        {formatMoney(breakdown?.revenue ?? 0)}
                      </span>
                    </p>
                    <p>
                      Закуп:{" "}
                      <span className="tabular-nums">
                        {formatMoney(breakdown?.cogs ?? 0)}
                      </span>
                    </p>
                    <p>
                      Расходы:{" "}
                      <span className="tabular-nums">
                        {formatMoney(
                          Math.max(
                            0,
                            (breakdown?.expenses ?? 0) -
                              (breakdown?.freelanceCost ?? 0),
                          ),
                        )}
                      </span>
                    </p>
                    <p>
                      Расходы на фрилансеров:{" "}
                      <span className="tabular-nums">
                        {formatMoney(breakdown?.freelanceCost ?? 0)}
                      </span>
                    </p>
                    <p>
                      ЗП:{" "}
                      <span className="tabular-nums">
                        {formatMoney(breakdown?.laborCost ?? 0)}
                      </span>
                    </p>
                    <p>
                      Монтажные:{" "}
                      <span className="tabular-nums">
                        {formatMoney(breakdown?.montageCost ?? 0)}
                      </span>
                    </p>
                    <p>
                      Агентские 5%:{" "}
                      <span className="tabular-nums">
                        {formatMoney(breakdown?.agency ?? 0)}
                      </span>
                      {breakdown?.agencyCost ? (
                        <span className="ml-1 text-caption text-[var(--muted)]">
                          (−{formatMoney(breakdown.agencyCost)} с фирмы)
                        </span>
                      ) : breakdown?.agencyToManagerOnly ? (
                        <span className="ml-1 text-caption text-[var(--muted)]">
                          (только ЗП менеджера)
                        </span>
                      ) : null}
                    </p>
                    <p className="font-medium">
                      Нетто:{" "}
                      <span className="tabular-nums text-[var(--accent-deep)]">
                        {formatMoney(breakdown?.net ?? 0)}
                      </span>
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
          {sharesCustom && (
            <p
              className={`mt-3 text-xs ${
                Math.abs(shareSum - 100) < 0.05
                  ? "text-[var(--muted)]"
                  : "text-warning"
              }`}
            >
              Сумма долей: {shareSum.toFixed(2)}%
              {Math.abs(shareSum - 100) >= 0.05
                ? " (будет нормализована при расчёте)"
                : ""}
            </p>
          )}
        </Card>
      </section>

      <section className="mb-6 space-y-3">
        <div>
          <h2 className="text-lg font-medium">Фрилансеры (авто из назначений)</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Не правятся здесь: ставка и монтаж задаются в назначениях на смете.
            Если человек и работал, и монтировал — две строки в расходе.
          </p>
        </div>
        <Card>
          {(data.autoExpenses ?? []).length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-[var(--muted)]">
              Фрилансеров на смете нет
            </p>
          ) : (
            <ul className="divide-y divide-[var(--line)] text-sm">
              {(data.autoExpenses ?? []).map((e, i) => (
                <li
                  key={`${e.name}-${i}`}
                  className="flex items-center justify-between px-4 py-3"
                >
                  <span>{e.name}</span>
                  <span className="tabular-nums">{formatMoney(e.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      <section className="mb-6 space-y-3">
        <div>
          <h2 className="text-lg font-medium">Расходы</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Позиции сметы с указанным закупом. Разница — сумма клиенту минус
            закуп.
          </p>
        </div>
        <Card>
          {costPositions.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-[var(--muted)]">
              Позиций с закупом нет
            </p>
          ) : (
            <TableColumns tableId="calc.costs" className="data-table-shell">
              <table className="data-table w-full min-w-[640px] text-left text-sm">
                <thead className="bg-[var(--table-head)] text-caption uppercase tracking-wider text-[var(--muted)]">
                  <tr>
                    <th data-col="name" data-label="Позиция" className="px-4 py-3">Позиция</th>
                    <th data-col="firm" data-label="Фирма" className="px-4 py-3">Фирма</th>
                    <th data-col="cost" data-label="Закуп" className="px-4 py-3 text-right">Закуп</th>
                    <th data-col="diff" data-label="Разница" className="px-4 py-3 text-right">Разница</th>
                  </tr>
                </thead>
                <tbody>
                  {costPositions.map((row) => (
                    <tr
                      key={row.id}
                      className="border-t border-[var(--line)]"
                    >
                      <td data-col="name" className="px-4 py-3">{row.name}</td>
                      <td data-col="firm" className="px-4 py-3">
                        {row.owners.length === 0 ? (
                          <span className="text-[var(--muted)]">—</span>
                        ) : (
                          <span className="inline-flex flex-wrap gap-0.5">
                            {CATALOG_OWNERS.filter((o) =>
                              row.owners.includes(o.value),
                            ).map((o) => (
                              <span
                                key={o.value}
                                title={o.label}
                                className="rounded border border-[var(--solid)] bg-[var(--solid)] px-1.5 py-0.5 text-caption font-medium uppercase text-[var(--on-solid)]"
                              >
                                {o.short}
                              </span>
                            ))}
                          </span>
                        )}
                      </td>
                      <td data-col="cost" className="px-4 py-3 text-right tabular-nums">
                        {formatMoney(row.cost)}
                      </td>
                      <td
                        data-col="diff"
                        className={`px-4 py-3 text-right tabular-nums ${
                          row.diff > 0
                            ? "text-success"
                            : row.diff < 0
                              ? "text-[var(--danger)]"
                              : ""
                        }`}
                      >
                        {row.diff > 0
                          ? `+${formatMoney(row.diff)}`
                          : formatMoney(row.diff)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableColumns>
          )}
        </Card>
      </section>

      <section className="mb-6 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-medium">Дополнительные расходы</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Режим «Доли»: без тегов — по долям выручки; с тегами ШМ/ДК/NE —
              поровну между выбранными. Режим «Суммы» — натуральные суммы на
              компании.
            </p>
          </div>
          <DirectoryAddButton
            title="Добавить расход"
            icon={<IconPlusDoc />}
            onClick={() =>
              setExpenses((prev) => [
                ...prev,
                {
                  name: "",
                  amount: 0,
                  mode: "SHARE",
                  company: null,
                  owners: [],
                  amounts: emptyAmounts(),
                  payeeKind: "NONE",
                  userId: null,
                  sortOrder: prev.length,
                },
              ])
            }
          />
        </div>

        <Card>
          {expenses.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-[var(--muted)]">
              Доп. расходов пока нет
            </p>
          ) : (
            <TableColumns tableId="calc.expenses" className="data-table-shell">
              <table className="data-table data-table--editable w-full min-w-[600px] text-left text-sm">
                <thead className="bg-[var(--table-head)] text-caption uppercase tracking-wider text-[var(--muted)]">
                  <tr>
                    <th data-col="name" data-label="Название" className="px-4 py-3">Название</th>
                    <th data-col="amount" data-label="Сумма" className="px-4 py-3 w-28">Сумма</th>
                    <th data-col="split" data-label="Распределение" className="px-4 py-3">Распределение</th>
                    <th className="px-4 py-3 w-20" />
                  </tr>
                </thead>
                <tbody>
                  {expenses.map((e, idx) => {
                    const amountSum =
                      e.amounts.SHOW_MASTER +
                      e.amounts.DIAKOM +
                      e.amounts.NE_EVENT;
                    return (
                      <tr
                        key={e.id ?? `new-${idx}`}
                        className="border-t border-[var(--line)] align-top"
                      >
                        <td data-col="name" className="px-4 py-2">
                          <input
                            className="field"
                            placeholder="Например, транспорт"
                            value={e.name}
                            onChange={(ev) =>
                              setExpenses((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, name: ev.target.value }
                                    : row,
                                ),
                              )
                            }
                          />
                          <select
                            className="field mt-1"
                            value={e.payeeKind}
                            onChange={(ev) =>
                              setExpenses((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? {
                                        ...row,
                                        payeeKind: ev.target
                                          .value as ExpensePayee,
                                        userId:
                                          ev.target.value === "NONE"
                                            ? null
                                            : row.userId,
                                      }
                                    : row,
                                ),
                              )
                            }
                          >
                            <option value="NONE">Подрядчику</option>
                            <option value="RENTAL">Аренда</option>
                            <option value="COMPENSATION">
                              Компенсация расходов
                            </option>
                          </select>
                          {e.payeeKind !== "NONE" ? (
                            <select
                              className="field mt-1"
                              value={e.userId ?? ""}
                              onChange={(ev) =>
                                setExpenses((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? {
                                          ...row,
                                          userId: ev.target.value || null,
                                        }
                                      : row,
                                  ),
                                )
                              }
                            >
                              <option value="">Сотрудник</option>
                              {staffPeople.map((p) => {
                                const same = staffPeople.filter(
                                  (x) => x.name === p.name,
                                ).length;
                                return (
                                  <option key={p.id} value={p.id}>
                                    {same > 1 && p.email
                                      ? `${p.name} · ${p.email}`
                                      : p.name}
                                  </option>
                                );
                              })}
                            </select>
                          ) : null}
                        </td>
                        <td className="px-4 py-2">
                          {e.mode === "SHARE" ? (
                            <input
                              type="number"
                              min={0}
                              className="field"
                              value={e.amount}
                              onChange={(ev) =>
                                setExpenses((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? {
                                          ...row,
                                          amount: Number(ev.target.value) || 0,
                                        }
                                      : row,
                                  ),
                                )
                              }
                            />
                          ) : (
                            <div className="pt-1 text-right tabular-nums text-[var(--muted)]">
                              {formatMoney(amountSum)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2">
                          <div className="mb-2 inline-flex rounded-md border border-[var(--line)] p-0.5 text-caption">
                            <button
                              type="button"
                              className={`rounded px-2 py-0.5 ${
                                e.mode === "SHARE"
                                  ? "bg-[var(--solid)] text-[var(--on-solid)]"
                                  : "text-[var(--muted)] hover:text-[var(--ink)]"
                              }`}
                              onClick={() =>
                                setExpenses((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, mode: "SHARE" }
                                      : row,
                                  ),
                                )
                              }
                            >
                              Доли
                            </button>
                            <button
                              type="button"
                              className={`rounded px-2 py-0.5 ${
                                e.mode === "AMOUNT"
                                  ? "bg-[var(--solid)] text-[var(--on-solid)]"
                                  : "text-[var(--muted)] hover:text-[var(--ink)]"
                              }`}
                              onClick={() =>
                                setExpenses((prev) =>
                                  prev.map((row, i) => {
                                    if (i !== idx) return row;
                                    const owners =
                                      row.owners.length > 0
                                        ? row.owners
                                        : CATALOG_OWNERS.map((o) => o.value);
                                    return {
                                      ...row,
                                      mode: "AMOUNT",
                                      amounts: seedAmounts(
                                        owners,
                                        row.amount || amountSum || 0,
                                      ),
                                    };
                                  }),
                                )
                              }
                            >
                              Суммы
                            </button>
                          </div>

                          {e.mode === "SHARE" ? (
                            <div>
                              <OwnerTagsPicker
                                label=""
                                compact
                                value={e.owners}
                                onChange={(owners) =>
                                  setExpenses((prev) =>
                                    prev.map((row, i) =>
                                      i === idx
                                        ? {
                                            ...row,
                                            owners: normalizeOwners(owners),
                                            company:
                                              owners.length === 1
                                                ? owners[0]
                                                : null,
                                          }
                                        : row,
                                    ),
                                  )
                                }
                              />
                              <p className="mt-1 text-caption text-[var(--muted)]">
                                {e.owners.length === 0
                                  ? "Без тегов — по долям выручки сметы"
                                  : `Поровну между ${e.owners.length}`}
                              </p>
                            </div>
                          ) : (
                            <div className="grid gap-2 sm:grid-cols-3">
                              {CATALOG_OWNERS.map((c) => (
                                <label key={c.value} className="block text-xs">
                                  <span className="text-[var(--muted)]">
                                    {c.short}
                                  </span>
                                  <input
                                    type="number"
                                    min={0}
                                    className="field mt-0.5"
                                    value={e.amounts[c.value]}
                                    onChange={(ev) =>
                                      setExpenses((prev) =>
                                        prev.map((row, i) =>
                                          i === idx
                                            ? {
                                                ...row,
                                                mode: "AMOUNT",
                                                amounts: {
                                                  ...row.amounts,
                                                  [c.value]:
                                                    Number(ev.target.value) ||
                                                    0,
                                                },
                                              }
                                            : row,
                                        ),
                                      )
                                    }
                                  />
                                </label>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2">
                          <DirectoryIconButton
                            title="Удалить"
                            danger
                            onClick={() =>
                              setExpenses((prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                          >
                            <IconTrash />
                          </DirectoryIconButton>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableColumns>
          )}
          <div className="flex justify-end border-t border-[var(--line)] px-4 py-3">
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() => void save()}
            >
              <IconSave />
              Сохранить расходы
            </Button>
          </div>
        </Card>
      </section>
        </div>
      ) : null}
    </div>
  );
}

function CompanyAmounts({
  money,
  danger,
}: {
  money: FirmMoney;
  danger?: boolean;
}) {
  return (
    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-caption tabular-nums text-[var(--muted)]">
      {CATALOG_OWNERS.map((company) => {
        const amount = money.byCompany[company.value] ?? 0;
        return (
          <span
            key={company.value}
            className={danger && amount > 0 ? "text-[var(--danger)]" : undefined}
          >
            {company.short} {formatMoney(amount)}
          </span>
        );
      })}
      {money.untagged > 0 ? (
        <span className={danger ? "text-[var(--danger)]" : undefined}>
          без фирмы {formatMoney(money.untagged)}
        </span>
      ) : null}
    </p>
  );
}

function BudgetTrio({
  budgetLabel,
  actualLabel,
  budget,
  actual,
  overage,
}: {
  budgetLabel: string;
  actualLabel: string;
  budget: FirmMoney;
  actual: FirmMoney;
  overage: FirmMoney;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div>
        <p className="text-caption uppercase tracking-wider text-[var(--muted)]">
          {budgetLabel}
        </p>
        <p className="font-medium tabular-nums">{formatMoney(budget.total)}</p>
        <CompanyAmounts money={budget} />
      </div>
      <div>
        <p className="text-caption uppercase tracking-wider text-[var(--muted)]">
          {actualLabel}
        </p>
        <p className="font-medium tabular-nums">{formatMoney(actual.total)}</p>
        <CompanyAmounts money={actual} />
      </div>
      <div>
        <p className="text-caption uppercase tracking-wider text-[var(--muted)]">
          Перерасход
        </p>
        <p
          className={`font-medium tabular-nums ${
            overage.total > 0 ? "text-[var(--danger)]" : ""
          }`}
        >
          {formatMoney(overage.total)}
        </p>
        <CompanyAmounts money={overage} danger />
      </div>
    </div>
  );
}

function StaffBudgetBar({
  calculation,
  assignments,
}: {
  calculation?: CalculationPayload["calculation"];
  assignments: AssignmentRow[];
}) {
  const revenueByCompany = useMemo(() => {
    const out: Partial<Record<CatalogOwnerValue, number>> = {};
    for (const row of calculation?.breakdown ?? []) out[row.company] = row.revenue;
    return out;
  }, [calculation]);
  const montageActual = useMemo(
    () => actualByCompany(montagePayItems(assignments), revenueByCompany),
    [assignments, revenueByCompany],
  );
  const shiftActual = useMemo(
    () => actualByCompany(shiftPayItems(assignments), revenueByCompany),
    [assignments, revenueByCompany],
  );
  const montageBudget = calculation?.montageSplit?.budget;
  const shiftBudget = calculation?.shiftSplit?.budget;
  if (!montageBudget || !shiftBudget) return null;
  const montageOverage = overageByCompany(montageBudget, montageActual);
  const shiftOverage = overageByCompany(shiftBudget, shiftActual);
  const showMontage =
    montageBudget.total > 0 || montageActual.total > 0 || montageOverage.total > 0;
  const showShifts =
    shiftBudget.total > 0 || shiftActual.total > 0 || shiftOverage.total > 0;
  if (!showMontage && !showShifts) return null;

  return (
    <div className="space-y-4 border-b border-[var(--line)] px-4 py-3">
      {showMontage ? (
        <BudgetTrio
          budgetLabel="Бюджет монтажа (смета)"
          actualLabel="Факт (монтажники)"
          budget={montageBudget}
          actual={montageActual}
          overage={montageOverage}
        />
      ) : null}
      {showShifts ? (
        <BudgetTrio
          budgetLabel="Бюджет смен (смета)"
          actualLabel="Факт (смены)"
          budget={shiftBudget}
          actual={shiftActual}
          overage={shiftOverage}
        />
      ) : null}
    </div>
  );
}

function IconExcel() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="M8 3.5h7.5L19.5 8v11.5A1.5 1.5 0 0 1 18 21H8A1.5 1.5 0 0 1 6.5 19.5v-15A1.5 1.5 0 0 1 8 3.5Z" />
      <path d="M15.5 3.5V8H19.5" />
      <path d="m9 12 2.2 3.5L9 19M14.5 12 12.3 15.5 14.5 19" />
    </svg>
  );
}

function IconBack() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="M15 5 8 12l7 7" />
    </svg>
  );
}

function IconReset() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
      <path d="M4.5 5.5v5h5" />
    </svg>
  );
}

function companyExpenses(breakdown: {
  cogs?: number;
  expenses?: number;
  laborCost?: number;
  montageCost?: number;
  agency?: number;
} | undefined): number {
  if (!breakdown) return 0;
  return (
    (breakdown.cogs ?? 0) +
    (breakdown.expenses ?? 0) +
    (breakdown.laborCost ?? 0) +
    (breakdown.montageCost ?? 0) +
    (breakdown.agency ?? 0)
  );
}

function CompanyRentability({
  breakdown,
}: {
  breakdown:
    | {
        revenue: number;
        cogs?: number;
        expenses?: number;
        laborCost?: number;
        montageCost?: number;
        agency?: number;
      }
    | undefined;
}) {
  const ratio = rentabilityRatio(
    breakdown?.revenue ?? 0,
    companyExpenses(breakdown),
  );
  return (
    <span
      className={`text-sm font-medium tabular-nums ${rentabilityClass(ratio)}`}
      title="Выручка ÷ закуп, расходы, фриланс, ЗП, монтажные и агентские"
    >
      {formatRentability(ratio)}
    </span>
  );
}

function Stat({
  label,
  value,
  accent,
  danger,
  valueClassName,
  title,
}: {
  label: string;
  value: string;
  accent?: boolean;
  danger?: boolean;
  valueClassName?: string;
  title?: string;
}) {
  return (
    <Card className="p-4">
      <p className="text-xs uppercase tracking-[0.15em] text-[var(--muted)]">
        {label}
      </p>
      <p
        title={title}
        className={`mt-1 text-xl font-medium tracking-tight ${
          valueClassName ??
          (danger
            ? "text-[var(--danger)]"
            : accent
              ? "text-[var(--accent-deep)]"
              : "")
        }`}
      >
        {value}
      </p>
    </Card>
  );
}
