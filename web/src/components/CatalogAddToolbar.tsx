"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/cn";
import {
  ICON_SIZE,
  IconBriefcase,
  IconClipboard,
  IconComponents,
  IconFileExport,
  IconFolder,
  IconLock,
  IconLockOpen,
  IconPackage,
  IconPencil,
  IconQrcode,
  IconScissors,
  IconStack,
  IconTool,
  IconTrash,
  type AppIcon,
} from "@/components/ui/icons";

type AddAction =
  | "section"
  | "equipment"
  | "service"
  | "consumable"
  | "kit"
  | "component";

export const CATALOG_ADD_ACTIONS: Array<{
  id: AddAction;
  title: string;
  icon: AppIcon;
}> = [
  { id: "section", title: "+ Раздел", icon: IconFolder },
  { id: "equipment", title: "+ Оборудование", icon: IconBriefcase },
  { id: "service", title: "+ Услуга", icon: IconTool },
  { id: "consumable", title: "+ Расходный материал", icon: IconPackage },
  { id: "kit", title: "+ Комплект", icon: IconStack },
  { id: "component", title: "+ Комплектующие", icon: IconComponents },
];

function PlusBadge() {
  return (
    <span className="absolute -bottom-0.5 -right-0.5 flex size-3.5 items-center justify-center rounded-full bg-[var(--panel)] text-caption font-bold leading-none text-[var(--accent)] ring-1 ring-[var(--line)]">
      +
    </span>
  );
}

export function CatalogFolderLockButton({
  unlocked,
  onToggle,
  disabled,
}: {
  unlocked: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      title={
        unlocked
          ? "Разделы разблокированы — перетащите папку"
          : "Включить перемещение разделов"
      }
      aria-label={unlocked ? "Заблокировать разделы" : "Перемещать разделы"}
      aria-pressed={unlocked}
      disabled={disabled}
      onClick={onToggle}
      className={`rounded-md p-1.5 hover:bg-[var(--header-hover)] disabled:opacity-40 ${
        unlocked
          ? "bg-[var(--accent)]/10 text-[var(--accent)]"
          : "text-[var(--muted)] hover:text-[var(--ink)]"
      }`}
    >
      {unlocked ? <IconLockOpen size={ICON_SIZE.bar} /> : <IconLock size={ICON_SIZE.bar} />}
    </button>
  );
}

const toolbarBtn =
  "relative rounded-md p-1.5 text-[var(--muted)] transition-colors hover:bg-[var(--header-hover)] hover:text-[var(--ink)] disabled:opacity-40";

export function CatalogAddToolbar({
  onAction,
  disabled,
  onAddUnit,
}: {
  onAction: (action: AddAction) => void;
  disabled?: boolean;
  onAddUnit?: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      {onAddUnit ? (
        <button
          type="button"
          title="+ Единица"
          aria-label="+ Единица"
          disabled={disabled}
          onClick={onAddUnit}
          className={toolbarBtn}
        >
          <IconQrcode size={ICON_SIZE.bar} />
          <PlusBadge />
        </button>
      ) : null}
      {CATALOG_ADD_ACTIONS.map((a) => {
        const Icon = a.icon;
        return (
          <button
            key={a.id}
            type="button"
            title={a.title}
            aria-label={a.title}
            disabled={disabled}
            onClick={() => onAction(a.id)}
            className={toolbarBtn}
          >
            <Icon size={ICON_SIZE.bar} />
            <PlusBadge />
          </button>
        );
      })}
    </div>
  );
}

export function CatalogSelectionActions({
  count,
  clipboardLabel,
  onDelete,
  onPrintQr,
  onCut,
  onPaste,
  onRename,
  canRename,
  disabled,
}: {
  count: number;
  clipboardLabel?: string | null;
  onDelete: () => void;
  onPrintQr: () => void;
  onCut: () => void;
  onPaste?: () => void;
  onRename?: () => void;
  canRename?: boolean;
  disabled?: boolean;
}) {
  const hasClipboard = Boolean(clipboardLabel);
  if (count <= 0 && !hasClipboard) return null;
  const btn =
    "rounded-md p-1.5 transition-colors hover:bg-[var(--panel)] disabled:opacity-40";
  return (
    <div className="flex items-center gap-0.5 rounded-md border border-[var(--accent)]/30 bg-[var(--selected)] px-0.5 py-0.5 animate-fade-up">
      {count > 0 ? (
        <>
      <button
        type="button"
        disabled={disabled}
        title="Удалить"
        aria-label="Удалить"
        className={cn(btn, "text-[var(--danger)]")}
        onClick={onDelete}
      >
        <IconTrash size={ICON_SIZE.bar} />
      </button>
      <button
        type="button"
        disabled={disabled}
        title="QR-коды"
        aria-label="QR-коды"
        className={cn(btn, "text-[var(--ink)]")}
        onClick={onPrintQr}
      >
        <IconQrcode size={ICON_SIZE.bar} />
      </button>
      <button
        type="button"
        disabled={disabled}
        title="Вырезать"
        aria-label="Вырезать"
        className={cn(btn, "text-[var(--ink)]")}
        onClick={onCut}
      >
        <IconScissors size={ICON_SIZE.bar} />
      </button>
      {onRename ? (
        <button
          type="button"
          disabled={disabled || !canRename}
          title={
            canRename
              ? "Переименовать раздел"
              : "Выберите один раздел"
          }
          aria-label="Переименовать"
          className={cn(btn, "text-[var(--ink)]")}
          onClick={onRename}
        >
          <IconPencil size={ICON_SIZE.bar} />
        </button>
      ) : null}
        </>
      ) : null}
      {hasClipboard && onPaste ? (
        <button
          type="button"
          disabled={disabled}
          title={`Вставить «${clipboardLabel}» в текущий раздел`}
          aria-label={`Вставить ${clipboardLabel}`}
          className={cn(btn, "text-[var(--ink)]")}
          onClick={onPaste}
        >
          <IconClipboard size={ICON_SIZE.bar} />
        </button>
      ) : null}
    </div>
  );
}

export function CatalogExportMenu({
  onExportCsv,
  onImportCsv,
  onExportWarehouse,
  onSyncUnits,
  csvBusy,
}: {
  onExportCsv: () => void;
  onImportCsv: () => void;
  onExportWarehouse: () => void;
  onSyncUnits: () => void;
  csvBusy?: boolean;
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
        <IconFileExport size={ICON_SIZE.bar} />
      </button>
      {open ? (
        <div className="absolute right-0 z-30 mt-1 w-52 rounded-md border border-[var(--line)] bg-[var(--panel)] py-1 shadow-lg">
          <button
            type="button"
            disabled={csvBusy}
            className="flex w-full px-3 py-1.5 text-left text-sm text-[var(--ink)] hover:bg-[var(--header-hover)] disabled:opacity-40"
            onClick={() => run(onExportCsv)}
          >
            Экспорт CSV
          </button>
          <button
            type="button"
            disabled={csvBusy}
            className="flex w-full px-3 py-1.5 text-left text-sm text-[var(--ink)] hover:bg-[var(--header-hover)] disabled:opacity-40"
            onClick={() => run(onImportCsv)}
          >
            {csvBusy ? "CSV…" : "Импорт CSV"}
          </button>
          <button
            type="button"
            disabled={csvBusy}
            className="flex w-full px-3 py-1.5 text-left text-sm text-[var(--ink)] hover:bg-[var(--header-hover)] disabled:opacity-40"
            onClick={() => run(onExportWarehouse)}
          >
            Экспорт склада
          </button>
          <button
            type="button"
            disabled={csvBusy}
            className="flex w-full px-3 py-1.5 text-left text-sm text-[var(--ink)] hover:bg-[var(--header-hover)] disabled:opacity-40"
            onClick={() => run(onSyncUnits)}
          >
            {csvBusy ? "Догнать…" : "Догнать до склада"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export type { AddAction };
