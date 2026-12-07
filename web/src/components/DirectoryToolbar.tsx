"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ActionSheet, Button, type ActionSheetGroup } from "@/components/ui";
import {
  ICON_SIZE,
  IconCopy,
  IconDeviceFloppy,
  IconDots,
  IconFile,
  IconFolder,
  IconPencil,
  IconTrash as TrashGlyph,
  IconUpload,
} from "@/components/ui/icons";
import { cn } from "@/lib/cn";

const ICON_BTN =
  "rounded-md p-1.5 transition-colors hover:bg-[var(--header-hover)] disabled:opacity-40";

function PlusBadge() {
  return (
    <span className="absolute -bottom-0.5 -right-0.5 flex size-3.5 items-center justify-center rounded-full bg-[var(--panel)] text-caption font-bold leading-none text-[var(--accent)] ring-1 ring-[var(--line)]">
      +
    </span>
  );
}

export function DirectoryIconButton({
  title,
  onClick,
  disabled,
  danger,
  href,
  children,
  className,
}: {
  title: string;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
  href?: string;
  children: ReactNode;
  className?: string;
}) {
  const cls = cn(
    ICON_BTN,
    danger ? "text-[var(--danger)]" : "text-[var(--muted)] hover:text-[var(--ink)]",
    className,
  );
  if (href) {
    return (
      <Link href={href} title={title} aria-label={title} className={cls}>
        {children}
      </Link>
    );
  }
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={cls}
    >
      {children}
    </button>
  );
}

/* Прежние имена и размеры для CalculationEditor, пока он не перешёл на ui/icons. */
export function IconPlusDoc() {
  return <IconFile size={ICON_SIZE.bar} />;
}

export function IconTrash() {
  return <TrashGlyph size={ICON_SIZE.bar} />;
}

export function IconSave() {
  return <IconDeviceFloppy size={ICON_SIZE.lg} />;
}

export function IconEdit() {
  return <IconPencil size={ICON_SIZE.lg} />;
}

export function DirectoryAddButton({
  title,
  onClick,
  disabled,
  icon,
}: {
  title: string;
  onClick: () => void;
  disabled?: boolean;
  icon?: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "relative rounded-md p-1.5 text-[var(--muted)] transition-colors hover:bg-[var(--header-hover)] hover:text-[var(--ink)] disabled:opacity-40",
      )}
    >
      {icon ?? <IconFolder size={ICON_SIZE.bar} />}
      <PlusBadge />
    </button>
  );
}

export function DirectorySelectionActions({
  count,
  onDelete,
  onCopy,
  extra,
  disabled,
  deleteTitle = "Отключить выбранные",
}: {
  count: number;
  onDelete?: () => void;
  onCopy?: () => void;
  extra?: ReactNode;
  disabled?: boolean;
  deleteTitle?: string;
}) {
  if (count <= 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-0.5 rounded-md border border-[var(--accent)]/30 bg-[var(--selected)] px-0.5 py-0.5 animate-fade-up">
      {extra}
      {onDelete ? (
        <DirectoryIconButton
          title={deleteTitle}
          danger
          disabled={disabled}
          onClick={onDelete}
        >
          <TrashGlyph size={ICON_SIZE.bar} />
        </DirectoryIconButton>
      ) : null}
      {onCopy ? (
        <DirectoryIconButton
          title="Копировать"
          disabled={disabled}
          onClick={onCopy}
          className="text-[var(--ink)]"
        >
          <IconCopy size={ICON_SIZE.bar} />
        </DirectoryIconButton>
      ) : null}
    </div>
  );
}

export function DirectoryCsvMenu({
  onExport,
  onExportExcel,
  excelDisabled,
  excelHint,
  onImport,
  busy,
  exportLabel = "Экспорт CSV",
  importLabel = "Импорт CSV",
  extraExport,
}: {
  onExport: () => void;
  onExportExcel?: () => void;
  excelDisabled?: boolean;
  excelHint?: string;
  onImport?: () => void;
  busy?: boolean;
  exportLabel?: string;
  importLabel?: string;
  extraExport?: { label: string; onSelect: () => void };
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function run(fn: () => void) {
    setOpen(false);
    fn();
  }

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        title="Экспорт"
        aria-label="Экспорт"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="rounded-md p-1.5 text-[var(--muted)] hover:bg-[var(--header-hover)] hover:text-[var(--ink)]"
      >
        <IconUpload size={ICON_SIZE.bar} />
      </button>
      {open ? (
        <div className="absolute right-0 z-30 mt-1 min-w-56 rounded-md border border-[var(--line)] bg-[var(--panel)] py-1 shadow-lg">
          <button
            type="button"
            disabled={busy}
            className="flex w-full px-3 py-1.5 text-left text-sm text-[var(--ink)] hover:bg-[var(--header-hover)] disabled:opacity-40"
            onClick={() => run(onExport)}
          >
            {busy ? `${exportLabel}…` : exportLabel}
          </button>
          {extraExport ? (
            <button
              type="button"
              disabled={busy}
              className="flex w-full px-3 py-1.5 text-left text-sm text-[var(--ink)] hover:bg-[var(--header-hover)] disabled:opacity-40"
              onClick={() => run(extraExport.onSelect)}
            >
              {extraExport.label}
            </button>
          ) : null}
          {onExportExcel ? (
            <button
              type="button"
              disabled={busy || excelDisabled}
              title={excelDisabled ? excelHint : undefined}
              className="flex w-full px-3 py-1.5 text-left text-sm text-[var(--ink)] hover:bg-[var(--header-hover)] disabled:opacity-40"
              onClick={() => run(onExportExcel)}
            >
              {busy ? "Excel…" : "Экспорт Excel (сводная)"}
            </button>
          ) : null}
          {onImport ? (
            <button
              type="button"
              disabled={busy}
              className="flex w-full px-3 py-1.5 text-left text-sm text-[var(--ink)] hover:bg-[var(--header-hover)] disabled:opacity-40"
              onClick={() => run(onImport)}
            >
              {busy ? `${importLabel}…` : importLabel}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Тулбар справочника на мобильном: поиск на всю ширину, одно главное действие
 * кнопкой, остальное — в шите с подписями.
 *
 * Стоит рядом с десктопным тулбаром (`md:hidden` против `hidden md:flex`), а не
 * вместо него: на десктопе иконки с `title` быстрее, чем шит в два тапа.
 */
export function DirectoryMobileBar({
  q,
  onQ,
  searchPlaceholder,
  filter,
  primary,
  sheetTitle,
  groups = [],
  csv,
  selection,
}: {
  /** Без `onQ` строка поиска не рисуется — не во всех справочниках она есть. */
  q?: string;
  onQ?: (value: string) => void;
  searchPlaceholder?: string;
  /** Свой фильтр на всю ширину над кнопками: выбор периода, статуса. */
  filter?: ReactNode;
  /** Главное действие — обычно «добавить». Остаётся кнопкой, а не уходит в шит. */
  primary?: { label: string; onClick: () => void };
  sheetTitle: string;
  /** Группы поверх стандартной «Таблица» с CSV. */
  groups?: ActionSheetGroup[];
  csv?: {
    busy?: boolean;
    onExport: () => void;
    onImport?: () => void;
    exportLabel?: string;
    importLabel?: string;
    extraExport?: { label: string; onSelect: () => void };
  };
  selection?: {
    count: number;
    busy?: boolean;
    onCopy?: () => void;
    onDelete?: () => void;
    deleteLabel?: string;
    /** Свои массовые операции отдельной строкой под счётчиком. */
    extra?: ReactNode;
  };
}) {
  const [sheetOpen, setSheetOpen] = useState(false);

  const sheetGroups: ActionSheetGroup[] = [
    ...groups,
    ...(csv
      ? [
          {
            title: "Таблица",
            items: [
              {
                label: csv.busy
                  ? `${csv.exportLabel ?? "Экспорт CSV"}…`
                  : csv.exportLabel ?? "Экспорт CSV",
                disabled: csv.busy,
                onSelect: csv.onExport,
              },
              ...(csv.extraExport
                ? [
                    {
                      label: csv.extraExport.label,
                      disabled: csv.busy,
                      onSelect: csv.extraExport.onSelect,
                    },
                  ]
                : []),
              ...(csv.onImport
                ? [
                    {
                      label: csv.busy
                        ? `${csv.importLabel ?? "Импорт CSV"}…`
                        : csv.importLabel ?? "Импорт CSV",
                      disabled: csv.busy,
                      onSelect: csv.onImport,
                    },
                  ]
                : []),
            ],
          },
        ]
      : []),
  ];

  const count = selection?.count ?? 0;

  const kebab =
    sheetGroups.length > 0 ? (
      <Button
        variant="icon"
        className="tap-target shrink-0 px-3"
        aria-label="Ещё действия"
        onClick={() => setSheetOpen(true)}
      >
        <IconDots size={ICON_SIZE.lg} />
      </Button>
    ) : null;

  return (
    <>
      <div className="flex flex-col gap-2 border-b border-[var(--line)] px-3 py-3 md:hidden">
        {onQ ? (
          <div className="flex items-center gap-2">
            <input
              type="search"
              className="field min-w-0 flex-1 text-sm"
              placeholder={searchPlaceholder}
              value={q ?? ""}
              onChange={(e) => onQ(e.target.value)}
            />
            {kebab}
          </div>
        ) : null}

        {filter}

        {/* Без поиска кебабу некуда встать — сажаем его в ряд с главной
            кнопкой, иначе он висит отдельной строкой у правого края. */}
        {primary || (!onQ && kebab) ? (
          <div className="flex items-center gap-2">
            {primary ? (
              <Button
                variant="secondary"
                className="tap-target min-w-0 flex-1"
                onClick={primary.onClick}
              >
                {primary.label}
              </Button>
            ) : null}
            {onQ ? null : kebab}
          </div>
        ) : null}

        {count > 0 ? (
          <div className="animate-fade-up flex flex-col gap-2 rounded-md border border-[var(--accent)]/30 bg-[var(--selected)] px-3 py-1.5">
            <div className="flex items-center gap-2">
              <span className="text-sm">Выбрано: {count}</span>
              {selection?.onCopy ? (
                <button
                  type="button"
                  disabled={selection.busy}
                  onClick={selection.onCopy}
                  className="tap-target ml-auto px-2 text-sm text-[var(--ink)] disabled:opacity-40"
                >
                  Копировать
                </button>
              ) : null}
              {selection?.onDelete ? (
                <button
                  type="button"
                  disabled={selection.busy}
                  onClick={selection.onDelete}
                  className={cn(
                    "tap-target px-2 text-sm text-[var(--danger)] disabled:opacity-40",
                    !selection.onCopy && "ml-auto",
                  )}
                >
                  {selection.deleteLabel ?? "Отключить"}
                </button>
              ) : null}
            </div>
            {selection?.extra}
          </div>
        ) : null}
      </div>

      <ActionSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={sheetTitle}
        groups={sheetGroups}
      />
    </>
  );
}

/** Название в первом столбце списка: переход в карточку вместо иконки справа. */
export function DirectoryNameLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "font-medium text-[var(--accent-deep)] underline-offset-2 hover:text-[var(--accent)] hover:underline",
        className,
      )}
    >
      {children}
    </Link>
  );
}

export function downloadCsvRows(filename: string, rows: string[][]): string {
  const esc = (cell: string) => {
    if (/[",\n\r]/.test(cell)) return `"${cell.replace(/"/g, '""')}"`;
    return cell;
  };
  const csv = `\uFEFF${rows.map((r) => r.map((c) => esc(c ?? "")).join(",")).join("\r\n")}\r\n`;
  const blob = new Blob([csv], { type: "text/csv; charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(objectUrl);
  return "CSV скачан";
}

export async function downloadCsvExport(
  url: string,
  doneMessage = "CSV скачан",
): Promise<string> {
  const res = await fetch(url, { credentials: "same-origin" });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(
      typeof data.error === "string" ? data.error : "Не удалось экспортировать",
    );
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download =
    res.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ||
    "export.csv";
  a.click();
  URL.revokeObjectURL(objectUrl);
  return doneMessage;
}

export async function uploadCsvImport(
  url: string,
  file: File,
): Promise<string> {
  const fd = new FormData();
  fd.set("file", file);
  const res = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    body: fd,
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    created?: number;
    updated?: number;
    skipped?: number;
    errors?: string[];
    errorCount?: number;
    note?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || data.errors?.[0] || "Не удалось импортировать");
  }
  const parts = [
    data.created ? `создано ${data.created}` : "",
    data.updated ? `обновлено ${data.updated}` : "",
    data.skipped ? `пропущено ${data.skipped}` : "",
  ].filter(Boolean);
  const extra = [
    data.note,
    data.errorCount && data.errors?.length
      ? data.errors.slice(0, 3).join("; ")
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (parts.join(", ") || "Импорт выполнен") + (extra ? ` · ${extra}` : "");
}

export async function postBulkAction(
  url: string,
  action: "delete" | "copy" | "paid" | "invoice" | "activate" | "deactivate" | "role" | "addSpecialty",
  ids: string[],
  extra?: Record<string, unknown>,
): Promise<{ count?: number; skipped?: number }> {
  const res = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ids, ...extra }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    count?: number;
    skipped?: number;
  };
  if (!res.ok) {
    throw new Error(data.error || "Не удалось выполнить действие");
  }
  return data;
}
