"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  DataCards,
  EmptyState,
  PageHeader,
  RowCheckbox,
  SortableTh,
  StatusBadge,
  TableColumns,
  TableSkeleton,
  useShiftRange,
  useTableSort,
  type LifecycleStatus,
  LIFECYCLE_LABELS,
  lifecycleLabel,
} from "@/components/ui";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useRememberedState } from "@/lib/use-view-memory";
import { QuoteImportModal } from "@/components/QuoteImportModal";
import { DateRangePicker } from "@/components/DateRangePicker";
import { CreateFromTemplateModal } from "@/components/QuoteTemplateActions";
import {
  DirectoryAddButton,
  DirectoryCardLink,
  DirectoryCsvMenu,
  DirectoryMobileBar,
  DirectorySelectionActions,
  downloadCsvExport,
  postBulkAction,
  uploadCsvImport,
} from "@/components/DirectoryToolbar";
import {
  ICON_SIZE,
  IconFile,
  IconFileSpreadsheet,
  IconFileText,
} from "@/components/ui/icons";
import {
  endDateFromDuration,
  formatIsoRuDate,
  formatRuDate,
  parseEventDate,
  rangesOverlap,
} from "@/lib/dates";
import { dateSortValue } from "@/lib/table-sort";
import { isManager as roleIsManager, isQuoteOwnerRole } from "@/lib/roles";

type QuoteRow = {
  id: string;
  proposalNumber: string;
  eventName: string;
  date: string;
  durationDays: number;
  client: string;
  lifecycle: string;
  createdAt: string;
  updatedAt: string;
  owner: { name: string };
  _count: { blocks: number };
};

type ManagerOption = { id: string; name: string };

function isLifecycle(value: string): value is LifecycleStatus {
  return value in LIFECYCLE_LABELS;
}

function formatQuoteDates(date: string, durationDays: number) {
  const start = parseEventDate(date);
  if (!start) return date || "—";
  const days = Math.max(1, durationDays || 1);
  if (days <= 1) return formatRuDate(start);
  return `${formatRuDate(start)} — ${formatRuDate(endDateFromDuration(start, days))}`;
}

const QUOTE_SEARCH_FIELDS = [
  { value: "name", label: "Название", placeholder: "Название или номер" },
  { value: "client", label: "Клиент", placeholder: "Клиент" },
  { value: "venue", label: "Площадка", placeholder: "Площадка" },
  { value: "manager", label: "Менеджер", placeholder: "Менеджер" },
] as const;

type QuoteSearchField = (typeof QUOTE_SEARCH_FIELDS)[number]["value"];

function isQuoteSearchField(value: string): value is QuoteSearchField {
  return QUOTE_SEARCH_FIELDS.some((item) => item.value === value);
}

function QuoteListSearch({
  field,
  query,
  onField,
  onQuery,
  onCommit,
}: {
  field: QuoteSearchField;
  query: string;
  onField: (field: QuoteSearchField) => void;
  onQuery: (query: string) => void;
  onCommit: () => void;
}) {
  const placeholder =
    QUOTE_SEARCH_FIELDS.find((item) => item.value === field)?.placeholder ??
    "Поиск";
  return (
    <div className="w-full min-w-0 text-sm">
      <span className="text-[var(--muted)]">Поиск</span>
      <div className="mt-1 flex gap-1.5">
        <div className="w-[8.75rem] shrink-0">
          <select
            className="field"
            aria-label="Поле поиска"
            value={field}
            onChange={(e) => {
              if (isQuoteSearchField(e.target.value)) onField(e.target.value);
            }}
          >
            {QUOTE_SEARCH_FIELDS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0 flex-1">
          <input
            type="search"
            className="field"
            placeholder={placeholder}
            aria-label={placeholder}
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onCommit();
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}

function quoteSortValue(q: QuoteRow, key: string) {
  switch (key) {
    case "number": {
      const n = Number(q.proposalNumber);
      return Number.isFinite(n) && q.proposalNumber.trim() !== ""
        ? n
        : q.proposalNumber;
    }
    case "event":
      return q.eventName;
    case "date":
      return dateSortValue(q.date);
    case "created":
      return dateSortValue(q.createdAt);
    case "lifecycle":
      return lifecycleLabel(q.lifecycle);
    case "client":
      return q.client;
    case "owner":
      return q.owner.name;
    case "blocks":
      return q._count.blocks;
    default:
      return null;
  }
}

export default function QuotesPage() {
  const router = useRouter();
  const { data: session } = useSession();
  const applyRange = useShiftRange();
  const isManager = roleIsManager(session?.user?.role);
  const isBrigadier = session?.user?.role === "BRIGADIER";
  const [quotes, setQuotes] = useState<QuoteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [pendingDelete, setPendingDelete] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [copying, setCopying] = useState(false);
  const [fromTemplateOpen, setFromTemplateOpen] = useState(false);
  const [managers, setManagers] = useState<ManagerOption[]>([]);
  const [defaultOwnerId, setDefaultOwnerId] = useState("");
  const [periodDate, setPeriodDate] = useRememberedState("quotes.periodDate", "");
  const [periodDays, setPeriodDays] = useRememberedState("quotes.periodDays", 1);
  const [searchField, setSearchField] = useRememberedState<QuoteSearchField>(
    "quotes.searchField",
    "name",
  );
  const [searchInput, setSearchInput] = useRememberedState("quotes.searchInput", "");
  const [searchQuery, setSearchQuery] = useRememberedState("quotes.searchQuery", "");
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvMessage, setCsvMessage] = useState("");
  const [importNotice, setImportNotice] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const csvImportRef = useRef<HTMLInputElement>(null);
  const excelImportRef = useRef<HTMLInputElement>(null);
  const importChoice = useRef<{ source: "excel" | "golova"; cashless: boolean }>({
    source: "excel",
    cashless: true,
  });
  const searchRef = useRef({ field: searchField, query: searchQuery });
  useLayoutEffect(() => {
    searchRef.current = { field: searchField, query: searchQuery };
  });
  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    const { field, query } = searchRef.current;
    const seq = ++requestSeq.current;
    try {
      const params = new URLSearchParams();
      const trimmed = query.trim();
      if (trimmed) {
        params.set("search", trimmed);
        params.set("by", field);
      }
      const qs = params.toString();
      const res = await fetch(qs ? `/api/quotes?${qs}` : "/api/quotes");
      if (seq !== requestSeq.current) return;
      if (res.status === 401) {
        router.push("/login?callbackUrl=/quotes");
        return;
      }
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(data)) {
        setQuotes([]);
        setError("Не удалось загрузить сметы. Попробуйте выйти и войти снова.");
        return;
      }
      setQuotes(data);
      setError("");
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setSearchQuery(searchInput.trim()),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [searchInput, setSearchQuery]);

  const listQueryKey = searchQuery
    ? `${searchField}\n${searchQuery}`
    : "";

  useEffect(() => {
    void load();
  }, [load, listQueryKey]);

  function onSearchField(next: QuoteSearchField) {
    setSearchField(next);
    setSearchQuery(searchInput.trim());
  }

  function commitSearch() {
    setSearchQuery(searchInput.trim());
  }

  useEffect(() => {
    if (!isManager) return;
    void fetch("/api/users")
      .then((r) => (r.ok ? r.json() : []))
      .then(
        (
          list: Array<{
            id: string;
            name: string;
            role: string;
            active: boolean;
          }>,
        ) => {
          if (!Array.isArray(list)) return;
          const ms = list
            .filter((u) => isQuoteOwnerRole(u.role) && u.active)
            .map((u) => ({ id: u.id, name: u.name }));
          setManagers(ms);
          setDefaultOwnerId(ms[0]?.id || "");
        },
      )
      .catch(() => {});
  }, [isManager]);

  async function createQuote() {
    setCreating(true);
    try {
      const res = await fetch("/api/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const text = await res.text();
      const data = text
        ? (JSON.parse(text) as { id?: string; error?: string })
        : {};
      if (res.status === 401) {
        router.push("/login?callbackUrl=/quotes");
        return;
      }
      if (!res.ok) {
        setError(
          typeof data.error === "string"
            ? data.error
            : "Не удалось создать смету",
        );
        return;
      }
      if (data.id) router.push(`/quotes/${data.id}`);
    } catch {
      setError("Не удалось создать смету");
    } finally {
      setCreating(false);
    }
  }

  async function removeQuote() {
    if (pendingDelete.length === 0) return;
    setDeleting(true);
    try {
      await postBulkAction("/api/quotes/bulk", "delete", pendingDelete);
      setPendingDelete([]);
      setSelectedIds(new Set());
      void load();
    } catch {
      setError("Не все выбранные сметы удалось удалить");
    } finally {
      setDeleting(false);
    }
  }

  async function copySelectedQuotes() {
    const selected = quotes.filter((quote) => selectedIds.has(quote.id));
    if (selected.length === 0) return;
    setCopying(true);
    setError("");
    try {
      const results = await Promise.all(
        selected.map((quote) =>
          fetch(`/api/quotes/${quote.id}/duplicate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              date: quote.date || "",
              durationDays: Math.max(1, quote.durationDays || 1),
            }),
          }),
        ),
      );
      if (results.some((res) => !res.ok)) {
        setError("Не все выбранные сметы удалось скопировать");
        return;
      }
      setSelectedIds(new Set());
      await load();
    } finally {
      setCopying(false);
    }
  }

  function toggleQuote(id: string, shiftKey = false) {
    setSelectedIds((prev) =>
      applyRange(
        filteredQuotes.map((quote) => quote.id),
        prev,
        id,
        shiftKey,
      ),
    );
  }

  const periodFiltered = useMemo(() => {
    const periodStart = parseEventDate(periodDate);
    const matching = periodStart
      ? quotes.filter((q) => {
          const start = parseEventDate(q.date);
          if (!start) return false;
          const days = Math.max(1, periodDays || 1);
          return rangesOverlap(start, q.durationDays || 1, periodStart, days);
        })
      : quotes;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return [...matching].sort((a, b) => {
      const aDate = parseEventDate(a.date);
      const bDate = parseEventDate(b.date);
      if (!aDate && !bDate) return b.updatedAt.localeCompare(a.updatedAt);
      if (!aDate) return 1;
      if (!bDate) return -1;

      const aDistance = Math.abs(aDate.getTime() - today.getTime());
      const bDistance = Math.abs(bDate.getTime() - today.getTime());
      return aDistance - bDistance || bDate.getTime() - aDate.getTime();
    });
  }, [quotes, periodDate, periodDays]);

  const { sorted: filteredQuotes, sort, onSort } = useTableSort(
    periodFiltered,
    quoteSortValue,
    "quotes.sort",
  );

  const allVisibleSelected =
    filteredQuotes.length > 0 &&
    filteredQuotes.every((quote) => selectedIds.has(quote.id));

  function toggleAllVisible() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        filteredQuotes.forEach((quote) => next.delete(quote.id));
      } else {
        filteredQuotes.forEach((quote) => next.add(quote.id));
      }
      return next;
    });
  }

  async function importExcel(files: File[]) {
    if (files.length === 0) return;
    setCreating(true);
    setError("");
    setImportNotice("");
    try {
      const form = new FormData();
      for (const file of files) form.append("file", file);
      form.append("source", importChoice.current.source);
      form.append("cashless", importChoice.current.cashless ? "1" : "0");
      const res = await fetch("/api/quotes/import-excel", {
        method: "POST",
        body: form,
      });
      const text = await res.text();
      const data = text
        ? (JSON.parse(text) as {
            id?: string;
            error?: string;
            unmatched?: string[];
            imported?: Array<{
              id: string;
              proposalNumber: string;
              unmatched?: string[];
            }>;
            failed?: Array<{ fileName: string; error: string }>;
          })
        : {};
      if (res.status === 401) {
        router.push("/login?callbackUrl=/quotes");
        return;
      }
      const imported = Array.isArray(data.imported) ? data.imported : [];
      const failed = Array.isArray(data.failed) ? data.failed : [];
      if (!res.ok && imported.length === 0) {
        const failText = failed
          .map((f) => `${f.fileName}: ${f.error}`)
          .join("; ");
        setError(
          failText ||
            (typeof data.error === "string"
              ? data.error
              : "Не удалось импортировать Excel"),
        );
        return;
      }
      if (imported.length === 1 && failed.length === 0) {
        const unmatched = Array.isArray(imported[0].unmatched)
          ? imported[0].unmatched.length
          : Array.isArray(data.unmatched)
            ? data.unmatched.length
            : 0;
        const q = unmatched > 0 ? `?imported=${unmatched}` : "";
        router.push(`/quotes/${imported[0].id}${q}`);
        return;
      }
      await load();
      const okText =
        imported.length === 1
          ? `Импортирована смета КП ${imported[0].proposalNumber}`
          : `Импортировано ${imported.length} смет (${imported
              .map((q) => `КП ${q.proposalNumber}`)
              .join(", ")})`;
      const failText = failed
        .map((f) => `${f.fileName}: ${f.error}`)
        .join("; ");
      if (failText) setError(failText);
      setImportNotice(okText);
    } catch {
      setError("Не удалось импортировать Excel");
    } finally {
      setCreating(false);
    }
  }

  async function exportCsv() {
    setCsvBusy(true);
    setCsvMessage("");
    try {
      setCsvMessage(await downloadCsvExport("/api/quotes/csv"));
    } catch (e) {
      setCsvMessage(e instanceof Error ? e.message : "Не удалось экспортировать");
    } finally {
      setCsvBusy(false);
    }
  }

  async function exportPack() {
    setCsvBusy(true);
    setCsvMessage("");
    try {
      setCsvMessage(
        await downloadCsvExport("/api/quotes/pack", "Сметы скачаны"),
      );
    } catch (e) {
      setCsvMessage(e instanceof Error ? e.message : "Не удалось экспортировать");
    } finally {
      setCsvBusy(false);
    }
  }

  async function importCsv(file: File) {
    setCsvBusy(true);
    setCsvMessage("");
    try {
      const isJson =
        file.name.toLowerCase().endsWith(".json") ||
        file.type.includes("json");
      setCsvMessage(
        await uploadCsvImport(
          isJson ? "/api/quotes/pack" : "/api/quotes/csv",
          file,
        ),
      );
      void load();
    } catch (e) {
      setCsvMessage(e instanceof Error ? e.message : "Не удалось импортировать");
    } finally {
      setCsvBusy(false);
    }
  }

  return (
    <div className="w-full px-3 py-4 md:px-6 md:py-6">
      <PageHeader
        title={isManager ? "Сметы" : "Мероприятия"}
        subtitle={
          isManager
            ? "КП с контролем склада, статусами и календарём"
            : isBrigadier
              ? "Все мероприятия — спецификации и назначения сотрудников"
              : "Мероприятия, на которые вас назначили"
        }
      />

      <section className="rounded-xl border border-[var(--line)] bg-[var(--panel)]">
        <DirectoryMobileBar
          filter={
            <div className="flex flex-col gap-2">
              <DateRangePicker
                date={periodDate}
                durationDays={periodDays}
                onChange={(date, days) => {
                  setPeriodDate(date);
                  setPeriodDays(days);
                }}
                label="Поиск по датам"
                emptyLabel="Все даты"
              />
              <QuoteListSearch
                field={searchField}
                query={searchInput}
                onField={onSearchField}
                onQuery={setSearchInput}
                onCommit={commitSearch}
              />
            </div>
          }
          primary={
            isManager
              ? {
                  label: creating ? "Создаём…" : "Новая смета",
                  onClick: () => void createQuote(),
                }
              : undefined
          }
          sheetTitle={isManager ? "Сметы" : "Мероприятия"}
          groups={
            isManager
              ? [
                  {
                    title: "Создать",
                    items: [
                      {
                        label: "Из шаблона",
                        icon: <IconFileText size={ICON_SIZE.bar} />,
                        disabled: creating,
                        onSelect: () => setFromTemplateOpen(true),
                      },
                      {
                        label: creating ? "Импортируем…" : "Импорт сметы",
                        hint: "Голова или Excel, нал или безнал",
                        icon: <IconFileSpreadsheet size={ICON_SIZE.bar} />,
                        disabled: creating,
                        onSelect: () => setImportOpen(true),
                      },
                    ],
                  },
                ]
              : []
          }
          csv={{
            busy: csvBusy,
            onExport: () => void exportCsv(),
            extraExport: isManager
              ? {
                  label: "Экспорт смет (JSON)",
                  onSelect: () => void exportPack(),
                }
              : undefined,
            onImport: isManager
              ? () => csvImportRef.current?.click()
              : undefined,
            importLabel: isManager ? "Импорт смет" : undefined,
          }}
          selection={
            isManager
              ? {
                  count: selectedIds.size,
                  busy: copying || deleting,
                  onCopy: () => void copySelectedQuotes(),
                  onDelete: () => setPendingDelete([...selectedIds]),
                  deleteLabel: "Удалить",
                }
              : undefined
          }
        />

        <div className="hidden w-full flex-wrap items-center gap-2 border-b border-[var(--line)] px-4 py-3 md:flex">
          {isManager ? (
            <>
              <DirectoryAddButton
                title={creating ? "Создаём…" : "Новая смета"}
                icon={<IconFile size={ICON_SIZE.bar} />}
                disabled={creating}
                onClick={() => void createQuote()}
              />
              <DirectoryAddButton
                title="Из шаблона"
                icon={<IconFileText size={ICON_SIZE.bar} />}
                disabled={creating}
                onClick={() => setFromTemplateOpen(true)}
              />
              <DirectoryAddButton
                title={creating ? "Импортируем…" : "Импорт сметы"}
                icon={<IconFileSpreadsheet size={ICON_SIZE.bar} />}
                disabled={creating}
                onClick={() => setImportOpen(true)}
              />
            </>
          ) : null}
          <div className="min-w-[12rem] max-w-[16rem] flex-1">
            <DateRangePicker
              date={periodDate}
              durationDays={periodDays}
              onChange={(date, days) => {
                setPeriodDate(date);
                setPeriodDays(days);
              }}
              label="Поиск по датам"
              emptyLabel="Все даты"
            />
          </div>
          <div className="min-w-[20rem] max-w-xl flex-[1.6]">
            <QuoteListSearch
              field={searchField}
              query={searchInput}
              onField={onSearchField}
              onQuery={setSearchInput}
              onCommit={commitSearch}
            />
          </div>
          <div className="ml-auto flex items-center gap-1">
            {isManager ? (
              <DirectorySelectionActions
                count={selectedIds.size}
                disabled={copying || deleting}
                onDelete={() => setPendingDelete([...selectedIds])}
                onCopy={() => void copySelectedQuotes()}
              />
            ) : null}
            <DirectoryCsvMenu
              busy={csvBusy}
              extraExport={
                isManager
                  ? {
                      label: "Экспорт смет (JSON)",
                      onSelect: () => void exportPack(),
                    }
                  : undefined
              }
              importLabel="Импорт смет"
              onExport={() => void exportCsv()}
              onImport={
                isManager ? () => csvImportRef.current?.click() : undefined
              }
            />
          </div>
        </div>

        <input
          ref={csvImportRef}
          type="file"
          accept=".json,.csv,application/json,text/csv"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void importCsv(file);
          }}
        />
        <input
          ref={excelImportRef}
          type="file"
          multiple
          accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel.sheet.macroEnabled.12"
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (files.length) void importExcel(files);
          }}
        />
        {csvMessage ? (
          <p className="border-b border-[var(--line)] px-4 py-2 text-xs text-[var(--muted)]">
            {csvMessage}
          </p>
        ) : null}
        {importNotice ? (
          <p className="border-b border-[var(--line)] px-4 py-2 text-sm text-[var(--ink)]">
            {importNotice}
          </p>
        ) : null}
        {error ? (
          <p className="border-b border-[var(--line)] px-4 py-2 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}

        {loading ? (
          <TableSkeleton rows={6} cols={8} />
        ) : filteredQuotes.length === 0 ? (
          quotes.length === 0 && searchQuery.length === 0 ? (
            <EmptyState
              title={isManager ? "Пока нет смет" : "Пока нет мероприятий"}
              description={
                isManager
                  ? "Создайте первую смету — она появится в списке и календаре"
                  : isBrigadier
                    ? "Когда менеджер создаст мероприятие, оно появится здесь"
                    : "Когда вас назначат на мероприятие, оно появится здесь"
              }
            />
          ) : (
            <EmptyState
              title={
                searchQuery
                  ? "Ничего не найдено"
                  : isManager
                    ? "Нет смет за период"
                    : "Нет мероприятий за период"
              }
              description={
                searchQuery
                  ? "Измените запрос, поле поиска или даты"
                  : "Измените даты или очистите фильтр, чтобы увидеть весь список"
              }
            />
          )
        ) : (
          <>
            <div className="p-3 md:hidden">
              <DataCards
                items={filteredQuotes.map((q) => ({
                  id: q.id,
                  title: `№ ${q.proposalNumber}${
                    q.eventName ? ` — ${q.eventName}` : ""
                  }`,
                  subtitle: q.client || undefined,
                  href: `/quotes/${q.id}`,
                  trailing: isLifecycle(q.lifecycle) ? (
                    <StatusBadge status={q.lifecycle} />
                  ) : (
                    q.lifecycle
                  ),
                  fields: [
                    {
                      label: "Даты",
                      value: formatQuoteDates(q.date, q.durationDays),
                    },
                    {
                      label: "Создана",
                      value: formatIsoRuDate(q.createdAt),
                    },
                    { label: "Автор", value: q.owner.name },
                  ],
                }))}
                selectedIds={selectedIds}
                onToggleSelect={isManager ? toggleQuote : undefined}
              />
            </div>
            <TableColumns tableId="quotes" className="data-table-shell hidden overflow-x-auto md:block">
              <table className="data-table w-full text-left text-sm">
            <thead className="bg-[var(--table-head)] text-caption text-[var(--muted)] font-medium">
              <tr>
                {isManager ? (
                  <th className="w-12 px-4 py-3">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      aria-label="Выбрать все сметы"
                      className="size-4 accent-[var(--accent)]"
                      onChange={toggleAllVisible}
                    />
                  </th>
                ) : null}
                <SortableTh
                  label="№"
                  sortKey="number"
                  state={sort}
                  onSort={onSort}
                  className="w-px whitespace-nowrap px-4 py-3"
                />
                <SortableTh
                  label="Мероприятие"
                  sortKey="event"
                  state={sort}
                  onSort={onSort}
                  className="px-4 py-3"
                />
                <SortableTh
                  label="Дата"
                  sortKey="date"
                  state={sort}
                  onSort={onSort}
                  className="px-4 py-3"
                />
                <SortableTh
                  label="Создана"
                  sortKey="created"
                  state={sort}
                  onSort={onSort}
                  className="px-4 py-3"
                />
                <SortableTh
                  label="Статус"
                  sortKey="lifecycle"
                  state={sort}
                  onSort={onSort}
                  className="px-4 py-3"
                />
                <SortableTh
                  label="Клиент"
                  sortKey="client"
                  state={sort}
                  onSort={onSort}
                  className="px-4 py-3"
                />
                <SortableTh
                  label="Автор"
                  sortKey="owner"
                  state={sort}
                  onSort={onSort}
                  className="px-4 py-3"
                />
                <SortableTh
                  label="Блоков"
                  sortKey="blocks"
                  state={sort}
                  onSort={onSort}
                  className="px-4 py-3"
                />
                <th className="w-12 px-4 py-3 text-left" />
              </tr>
            </thead>
            <tbody>
              {filteredQuotes.map((q) => (
                <tr
                  key={q.id}
                  className={
                    selectedIds.has(q.id)
                      ? "border-t border-[var(--line)] bg-[var(--selected)] transition-colors"
                      : "border-t border-[var(--line)] transition-colors hover:bg-subtle"
                  }
                >
                  {isManager ? (
                    <td className="px-4 py-3">
                      <RowCheckbox
                        checked={selectedIds.has(q.id)}
                        label={`Выбрать смету № ${q.proposalNumber}`}
                        onToggle={(shiftKey) => toggleQuote(q.id, shiftKey)}
                      />
                    </td>
                  ) : null}
                  <td data-col="number" className="px-4 py-3 whitespace-nowrap tabular-nums">
                    <Link
                      href={`/quotes/${q.id}`}
                      className="font-medium text-[var(--accent-deep)] hover:text-[var(--accent)] hover:underline"
                    >
                      № {q.proposalNumber}
                    </Link>
                  </td>
                  <td data-col="event" className="px-4 py-3">
                    <Link
                      href={`/quotes/${q.id}`}
                      className="text-[var(--ink)] hover:text-[var(--accent)] hover:underline"
                    >
                      {q.eventName || "—"}
                    </Link>
                  </td>
                  <td data-col="date" className="px-4 py-3 text-[var(--muted)]">
                    {formatQuoteDates(q.date, q.durationDays)}
                  </td>
                  <td data-col="created" className="px-4 py-3 text-[var(--muted)]">
                    {formatIsoRuDate(q.createdAt)}
                  </td>
                  <td data-col="lifecycle" className="px-4 py-3">
                    {isLifecycle(q.lifecycle) ? (
                      <StatusBadge status={q.lifecycle} />
                    ) : (
                      q.lifecycle
                    )}
                  </td>
                  <td data-col="client" className="px-4 py-3">{q.client || "—"}</td>
                  <td data-col="owner" className="px-4 py-3">{q.owner.name}</td>
                  <td data-col="blocks" className="px-4 py-3 text-left">{q._count.blocks}</td>
                  <td className="px-4 py-3 text-left">
                    <DirectoryCardLink href={`/quotes/${q.id}`} />
                  </td>
                </tr>
              ))}
            </tbody>
              </table>
            </TableColumns>
          </>
        )}
      </section>

      <ConfirmDialog
        open={pendingDelete.length > 0}
        title={
          pendingDelete.length > 1
            ? `Удалить ${pendingDelete.length} сметы?`
            : "Удалить смету?"
        }
        message="Выбранные сметы и связанные данные будут удалены без возможности восстановления."
        busy={deleting}
        onConfirm={removeQuote}
        onCancel={() => setPendingDelete([])}
      />

      {isManager && (
        <QuoteImportModal
          open={importOpen}
          busy={creating}
          onClose={() => setImportOpen(false)}
          onConfirm={(choice) => {
            importChoice.current = choice;
            setImportOpen(false);
            excelImportRef.current?.click();
          }}
        />
      )}

      {isManager && (
        <CreateFromTemplateModal
          open={fromTemplateOpen}
          onClose={() => setFromTemplateOpen(false)}
          managers={managers}
          defaultOwnerId={defaultOwnerId}
          onCreated={(id) => {
            setFromTemplateOpen(false);
            router.push(`/quotes/${id}`);
          }}
        />
      )}
    </div>
  );
}
