"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "./Button";
import { cn } from "./cn";
import {
  IconAlertTriangle,
  IconCircleCheck,
  IconInfoCircle,
  IconX,
  type AppIcon,
} from "./icons";
import { Modal } from "./Modal";
import { useIsClient } from "./useIsClient";

/*
 * Замена window.confirm / window.alert.
 *
 *   const confirm = useConfirm();
 *   if (!(await confirm({ title: "Удалить смету?", confirmLabel: "Удалить", tone: "danger" }))) return;
 *
 *   const notify = useNotify();
 *   notify({ title: "Не удалось сохранить", description: message, tone: "danger" });
 *
 * Провайдер смонтирован в корневых Providers, поэтому покрывает и (app),
 * и кабинет клиента, /kp, /q, /login. Вне провайдера хуки падают обратно
 * на родные confirm/alert.
 */

export type ConfirmTone = "default" | "danger";

export type ConfirmOptions = {
  title: string;
  description?: ReactNode;
  /** По умолчанию «Подтвердить»; для удаления — глагол действия: «Удалить». */
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
};

export type AlertOptions = {
  title: string;
  description?: ReactNode;
  okLabel?: string;
};

export type NoticeTone = "info" | "success" | "warning" | "danger";

export type NoticeOptions = {
  title: string;
  description?: ReactNode;
  tone?: NoticeTone;
  /** Мс до автоскрытия. По умолчанию 5 с, для ошибок 8 с. 0 — не скрывать. */
  duration?: number;
};

type ConfirmFn = (options: ConfirmOptions | string) => Promise<boolean>;
type AlertFn = (options: AlertOptions | string) => Promise<void>;
type NotifyFn = (options: NoticeOptions | string) => void;

type DialogsContextValue = {
  confirm: ConfirmFn;
  alert: AlertFn;
  notify: NotifyFn;
};

type PendingDialog = {
  id: number;
  kind: "confirm" | "alert";
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  tone: ConfirmTone;
  resolve: (value: boolean) => void;
};

type Notice = Required<Pick<NoticeOptions, "title" | "tone">> &
  Pick<NoticeOptions, "description"> & { id: number };

const DialogsContext = createContext<DialogsContextValue | null>(null);

function plainText(node: ReactNode): string {
  return typeof node === "string" || typeof node === "number" ? String(node) : "";
}

const fallback: DialogsContextValue = {
  confirm: async (options) => {
    const o = typeof options === "string" ? { title: options } : options;
    const extra = plainText(o.description);
    return window.confirm(extra ? `${o.title}\n\n${extra}` : o.title);
  },
  alert: async (options) => {
    const o = typeof options === "string" ? { title: options } : options;
    const extra = plainText(o.description);
    window.alert(extra ? `${o.title}\n\n${extra}` : o.title);
  },
  notify: (options) => {
    const o = typeof options === "string" ? { title: options } : options;
    const extra = plainText(o.description);
    window.alert(extra ? `${o.title}\n\n${extra}` : o.title);
  },
};

export function useConfirm(): ConfirmFn {
  return (useContext(DialogsContext) ?? fallback).confirm;
}

export function useAlert(): AlertFn {
  return (useContext(DialogsContext) ?? fallback).alert;
}

export function useNotify(): NotifyFn {
  return (useContext(DialogsContext) ?? fallback).notify;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<PendingDialog[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const seq = useRef(0);
  const timers = useRef(new Map<number, number>());

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const t of pending.values()) window.clearTimeout(t);
      pending.clear();
    };
  }, []);

  const dismissNotice = useCallback((id: number) => {
    const t = timers.current.get(id);
    if (t) window.clearTimeout(t);
    timers.current.delete(id);
    setNotices((list) => list.filter((n) => n.id !== id));
  }, []);

  const open = useCallback(
    (dialog: Omit<PendingDialog, "id" | "resolve">) =>
      new Promise<boolean>((resolve) => {
        seq.current += 1;
        setQueue((q) => [...q, { ...dialog, id: seq.current, resolve }]);
      }),
    [],
  );

  const value = useMemo<DialogsContextValue>(
    () => ({
      confirm: (options) => {
        const o = typeof options === "string" ? { title: options } : options;
        return open({
          kind: "confirm",
          title: o.title,
          description: o.description,
          confirmLabel: o.confirmLabel ?? "Подтвердить",
          cancelLabel: o.cancelLabel ?? "Отмена",
          tone: o.tone ?? "default",
        });
      },
      alert: async (options) => {
        const o = typeof options === "string" ? { title: options } : options;
        await open({
          kind: "alert",
          title: o.title,
          description: o.description,
          confirmLabel: o.okLabel ?? "Понятно",
          cancelLabel: "",
          tone: "default",
        });
      },
      notify: (options) => {
        const o = typeof options === "string" ? { title: options } : options;
        seq.current += 1;
        const id = seq.current;
        const tone = o.tone ?? "info";
        setNotices((list) => [
          ...list.slice(-3),
          { id, title: o.title, description: o.description, tone },
        ]);
        const duration = o.duration ?? (tone === "danger" ? 8000 : 5000);
        if (duration > 0) {
          timers.current.set(
            id,
            window.setTimeout(() => dismissNotice(id), duration),
          );
        }
      },
    }),
    [open, dismissNotice],
  );

  const current = queue[0];

  function settle(result: boolean) {
    if (!current) return;
    current.resolve(result);
    setQueue((q) => q.slice(1));
  }

  return (
    <DialogsContext.Provider value={value}>
      {children}
      {current ? (
        <ConfirmDialog key={current.id} dialog={current} onSettle={settle} />
      ) : null}
      <NoticeRegion notices={notices} onDismiss={dismissNotice} />
    </DialogsContext.Provider>
  );
}

function ConfirmDialog({
  dialog,
  onSettle,
}: {
  dialog: PendingDialog;
  onSettle: (result: boolean) => void;
}) {
  const descriptionId = useId();
  const danger = dialog.tone === "danger";
  const isAlert = dialog.kind === "alert";
  return (
    <Modal
      open
      role="alertdialog"
      title={dialog.title}
      describedBy={dialog.description ? descriptionId : undefined}
      onClose={() => onSettle(false)}
      className="max-w-md"
      overlayClassName="z-[90]"
      footer={
        <>
          {isAlert ? null : (
            <Button
              variant="secondary"
              size="sm"
              data-autofocus={danger ? "" : undefined}
              onClick={() => onSettle(false)}
            >
              {dialog.cancelLabel}
            </Button>
          )}
          <Button
            variant={danger ? "danger" : "primary"}
            size="sm"
            data-autofocus={danger ? undefined : ""}
            onClick={() => onSettle(true)}
          >
            {dialog.confirmLabel}
          </Button>
        </>
      }
    >
      {dialog.description ? (
        <div id={descriptionId} className="whitespace-pre-line text-sm text-[var(--muted)]">
          {dialog.description}
        </div>
      ) : null}
    </Modal>
  );
}

const NOTICE_ICON: Record<NoticeTone, AppIcon> = {
  info: IconInfoCircle,
  success: IconCircleCheck,
  warning: IconAlertTriangle,
  danger: IconAlertTriangle,
};

const NOTICE_TINT: Record<NoticeTone, string> = {
  info: "text-[var(--accent-text)]",
  success: "text-[var(--success)]",
  warning: "text-[var(--warning)]",
  danger: "text-[var(--danger)]",
};

function NoticeRegion({
  notices,
  onDismiss,
}: {
  notices: Notice[];
  onDismiss: (id: number) => void;
}) {
  const isClient = useIsClient();
  if (!isClient) return null;
  return createPortal(
    <div className="notice-region" aria-live="polite" aria-relevant="additions">
      {notices.map((notice) => {
        const Icon = NOTICE_ICON[notice.tone];
        return (
          <div
            key={notice.id}
            role={notice.tone === "danger" ? "alert" : "status"}
            className="notice"
          >
            <Icon className={cn("mt-0.5 shrink-0", NOTICE_TINT[notice.tone])} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-[var(--ink)]">{notice.title}</p>
              {notice.description ? (
                <div className="mt-0.5 whitespace-pre-line text-sm text-[var(--muted)]">
                  {notice.description}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              aria-label="Скрыть"
              className="-mr-1 -mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-[var(--radius-xs)] text-[var(--muted)] hover:bg-[var(--header-hover)] hover:text-[var(--ink)]"
              onClick={() => onDismiss(notice.id)}
            >
              <IconX size={14} />
            </button>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}
