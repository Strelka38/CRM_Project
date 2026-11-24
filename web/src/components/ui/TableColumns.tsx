"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
} from "react";
import { createPortal } from "react-dom";
import { useSession } from "next-auth/react";
import { cn } from "@/lib/cn";
import {
  columnPrefsKey,
  columnWidthsCss,
  columnWidthsKey,
  clampColumnWidth,
  hiddenColumnsCss,
  isColumnKey,
  nextHiddenColumns,
  normalizeColumnWidths,
  normalizeHiddenColumns,
  parseColumnWidths,
  parseHiddenColumns,
} from "@/lib/table-columns";

type ColumnMeta = {
  key: string;
  label: string;
};

function readHidden(userId: string, tableId: string): string[] {
  if (!userId || typeof window === "undefined") return [];
  try {
    return parseHiddenColumns(
      localStorage.getItem(columnPrefsKey(userId, tableId)),
    );
  } catch {
    return [];
  }
}

function writeHidden(userId: string, tableId: string, hidden: string[]) {
  if (!userId || typeof window === "undefined") return;
  try {
    localStorage.setItem(
      columnPrefsKey(userId, tableId),
      JSON.stringify(hidden),
    );
  } catch {
    /* приватный режим или переполненное хранилище — настройка живёт до перезагрузки */
  }
}

function readWidths(userId: string, tableId: string): Record<string, number> {
  if (!userId || typeof window === "undefined") return {};
  try {
    return parseColumnWidths(localStorage.getItem(columnWidthsKey(userId, tableId)));
  } catch {
    return {};
  }
}

function writeWidths(
  userId: string,
  tableId: string,
  widths: Record<string, number>,
) {
  if (!userId || typeof window === "undefined") return;
  try {
    localStorage.setItem(columnWidthsKey(userId, tableId), JSON.stringify(widths));
  } catch {
    /* то же хранилище, что и видимость столбцов */
  }
}

const RESIZE_EDGE = 7;

function scanColumns(root: HTMLElement): ColumnMeta[] {
  const table = root.querySelector(":scope > table");
  if (!table) return [];
  const seen = new Set<string>();
  const columns: ColumnMeta[] = [];
  for (const th of table.querySelectorAll(":scope > thead th[data-col]")) {
    const group = th.getAttribute("data-col-group") ?? "";
    const key = isColumnKey(group) ? group : (th.getAttribute("data-col") ?? "");
    const label = (th.getAttribute("data-label") || "").trim();
    if (!isColumnKey(key) || !label || seen.has(key)) continue;
    seen.add(key);
    columns.push({ key, label });
  }
  return columns;
}

export function TableColumns({
  tableId,
  className,
  children,
  rootRef,
}: {
  tableId: string;
  className?: string;
  children: ReactNode;
  /** Если оболочка таблицы уже нужна снаружи (drag-and-drop, измерение). */
  rootRef?: Ref<HTMLDivElement>;
}) {
  const { data: session } = useSession();
  const userId = session?.user?.id ?? "";
  const localRef = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const widthsRef = useRef(widths);
  widthsRef.current = widths;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const suppressClickRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [columns, setColumns] = useState<ColumnMeta[]>([]);
  const menuId = useId();

  useLayoutEffect(() => {
    if (!userId) return;
    const hiddenRaw = readHidden(userId, tableId);
    const hiddenNext = normalizeHiddenColumns(hiddenRaw);
    const widthsRaw = readWidths(userId, tableId);
    const widthsNext = normalizeColumnWidths(widthsRaw);
    setHidden(hiddenNext);
    setWidths(widthsNext);
    if (hiddenNext.join("\0") !== hiddenRaw.join("\0")) {
      writeHidden(userId, tableId, hiddenNext);
    }
    if (JSON.stringify(widthsNext) !== JSON.stringify(widthsRaw)) {
      writeWidths(userId, tableId, widthsNext);
    }
  }, [userId, tableId]);

  function setRoot(node: HTMLDivElement | null) {
    localRef.current = node;
    if (!rootRef) return;
    if (typeof rootRef === "function") rootRef(node);
    else (rootRef as { current: HTMLDivElement | null }).current = node;
  }

  function refreshColumns() {
    const root = localRef.current;
    if (!root) return;
    setColumns(scanColumns(root));
  }

  function toggle(key: string) {
    const hideable = columns.map((column) => column.key);
    setHidden((prev) => {
      const next = nextHiddenColumns(hideable, prev, key);
      if (userId) writeHidden(userId, tableId, next);
      return next;
    });
  }

  function showAll() {
    setHidden([]);
    if (userId) writeHidden(userId, tableId, []);
  }

  function edgeColumn(target: EventTarget | null, clientX: number) {
    if (!(target instanceof Element)) return null;
    const th = target.closest("thead th[data-col]");
    if (!th || !localRef.current?.contains(th)) return null;
    if (th.getAttribute("data-resize") === "off") return null;
    const group = th.getAttribute("data-col-group") ?? "";
    if (isColumnKey(group)) {
      const members = [
        ...localRef.current.querySelectorAll(
          `thead th[data-col-group="${group}"]`,
        ),
      ];
      const first = members[0]?.getBoundingClientRect();
      const last = members[members.length - 1]?.getBoundingClientRect();
      if (!first || !last || last.right - clientX > RESIZE_EDGE) return null;
      return { key: group, width: last.right - first.left };
    }
    const rect = th.getBoundingClientRect();
    if (rect.right - clientX > RESIZE_EDGE) return null;
    const key = th.getAttribute("data-col") ?? "";
    if (!isColumnKey(key)) return null;
    return { key, width: rect.width };
  }

  function onPointerDown(event: ReactPointerEvent) {
    if (event.button !== 0) return;
    const edge = edgeColumn(event.target, event.clientX);
    if (!edge) return;
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startW = widthsRef.current[edge.key] ?? edge.width;
    const key = edge.key;
    let current = {
      ...widthsRef.current,
      [key]: clampColumnWidth(startW),
    };
    widthsRef.current = current;
    setWidths(current);
    const move = (e: PointerEvent) => {
      current = {
        ...current,
        [key]: clampColumnWidth(startW + e.clientX - startX),
      };
      widthsRef.current = current;
      setWidths(current);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      const id = userIdRef.current;
      if (id) writeWidths(id, tableId, current);
      suppressClickRef.current = true;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function onDoubleClick(event: ReactMouseEvent) {
    const edge = edgeColumn(event.target, event.clientX);
    if (!edge) return;
    event.preventDefault();
    event.stopPropagation();
    const next = { ...widthsRef.current };
    delete next[edge.key];
    widthsRef.current = next;
    setWidths(next);
    if (userIdRef.current) writeWidths(userIdRef.current, tableId, next);
  }

  function onClickCapture(event: ReactMouseEvent) {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  const css = [hiddenColumnsCss(tableId, hidden), columnWidthsCss(tableId, widths)]
    .filter(Boolean)
    .join("");

  return (
    <div
      ref={setRoot}
      data-cols={tableId}
      className={cn("table-cols relative", className)}
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      onClickCapture={onClickCapture}
    >
      {css ? <style>{css}</style> : null}
      <ColumnPickerButton
        open={open}
        menuId={menuId}
        hiddenCount={hidden.length}
        onToggle={() => {
          setOpen((value) => {
            const next = !value;
            if (next) refreshColumns();
            return next;
          });
        }}
      />
      {children}
      {open ? (
        <ColumnMenu
          menuId={menuId}
          columns={columns}
          hidden={hidden}
          anchor={localRef.current?.querySelector("[data-column-picker]")}
          onClose={() => setOpen(false)}
          onToggle={toggle}
          onShowAll={showAll}
        />
      ) : null}
    </div>
  );
}

function ColumnPickerButton({
  open,
  menuId,
  hiddenCount,
  onToggle,
}: {
  open: boolean;
  menuId: string;
  hiddenCount: number;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      data-column-picker=""
      className={cn(
        "absolute right-1.5 top-1.5 z-20 flex size-7 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--table-head)] text-[var(--muted)] hover:border-[var(--hairline-strong)] hover:text-[var(--ink)]",
        (open || hiddenCount > 0) && "text-[var(--accent-deep)]",
      )}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? menuId : undefined}
      title={
        hiddenCount > 0
          ? `Столбцы · скрыто ${hiddenCount}`
          : "Столбцы"
      }
      onClick={onToggle}
    >
      <svg
        viewBox="0 0 16 16"
        className="size-3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        aria-hidden
      >
        <rect x="1.5" y="2.5" width="3.2" height="11" rx="0.6" />
        <rect x="6.4" y="2.5" width="3.2" height="11" rx="0.6" />
        <rect x="11.3" y="2.5" width="3.2" height="11" rx="0.6" />
      </svg>
    </button>
  );
}

function ColumnMenu({
  menuId,
  columns,
  hidden,
  anchor,
  onClose,
  onToggle,
  onShowAll,
}: {
  menuId: string;
  columns: ColumnMeta[];
  hidden: string[];
  anchor: Element | null | undefined;
  onClose: () => void;
  onToggle: (key: string) => void;
  onShowAll: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const hiddenSet = new Set(hidden);

  useLayoutEffect(() => {
    const rect = anchor?.getBoundingClientRect();
    if (!rect) return;
    const width = 220;
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    const top = Math.min(rect.bottom + 4, window.innerHeight - 16);
    setPos({ top, left });
  }, [anchor]);

  useEffect(() => {
    function onDoc(event: MouseEvent) {
      const target = event.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (anchor?.contains(target)) return;
      onClose();
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [anchor, onClose]);

  if (!pos || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={panelRef}
      id={menuId}
      role="dialog"
      aria-label="Столбцы"
      className="fixed z-[80] w-[13.75rem] rounded-lg border border-[var(--line)] bg-[var(--panel)] py-1 shadow-xl"
      style={{ top: pos.top, left: pos.left }}
    >
      <p className="px-3 py-1.5 text-caption uppercase tracking-wider text-[var(--muted)]">
        Столбцы
      </p>
      <ul className="max-h-72 overflow-y-auto">
        {columns.map((column) => {
          const visible = !hiddenSet.has(column.key);
          return (
            <li key={column.key}>
              <label className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm text-[var(--ink)] hover:bg-[var(--selected)]">
                <input
                  type="checkbox"
                  className="size-3.5 accent-[var(--accent)]"
                  checked={visible}
                  onChange={() => onToggle(column.key)}
                />
                <span className="min-w-0 truncate">{column.label}</span>
              </label>
            </li>
          );
        })}
        {columns.length === 0 ? (
          <li className="px-3 py-2 text-sm text-[var(--muted)]">Нет столбцов</li>
        ) : null}
      </ul>
      <div className="mt-1 border-t border-[var(--line)] px-2 py-1.5">
        <button
          type="button"
          className="w-full rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-sm text-[var(--accent-deep)] hover:bg-[var(--header-hover)] disabled:opacity-40"
          disabled={hidden.length === 0}
          onClick={onShowAll}
        >
          Показать все
        </button>
      </div>
    </div>,
    document.body,
  );
}
