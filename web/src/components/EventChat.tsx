"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { ICON_SIZE, IconChevronLeft, IconPaperclip, IconSend } from "@/components/ui/icons";
import type { EventChatPhase } from "@/lib/event-chat";
import {
  canEditBrief,
  canEditQuoteSchedule,
  canEditSpec,
  canManageQuotes,
} from "@/lib/roles";

type Message = {
  id: string;
  body: string;
  hasFile: boolean;
  filePurged: boolean;
  fileMime: string | null;
  fileName: string | null;
  createdAt: string;
  mine: boolean;
  author: { id: string; name: string };
};

type Payload = {
  phase: EventChatPhase;
  messages: Message[];
};

const FILE_ACCEPT =
  "image/png,image/jpeg,application/pdf,.pdf,.xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function sameDay(a: string, b: string | Date) {
  const da = new Date(a);
  const db = typeof b === "string" ? new Date(b) : b;
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

function dayLabel(iso: string) {
  const date = new Date(iso);
  if (sameDay(iso, new Date())) return "сегодня";
  return date.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
}

function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ChatHeaderLinks({
  links,
}: {
  links: {
    doc: { href: string; label: string } | null;
    brief: { href: string; label: string };
  };
}) {
  const className =
    "inline-flex h-8 shrink-0 items-center rounded-md border border-[var(--line)] bg-transparent px-2 text-xs text-[var(--ink)] hover:bg-[var(--header-hover)]";
  return (
    <div className="flex shrink-0 items-center gap-1">
      {links.doc ? (
        <Link href={links.doc.href} className={className}>
          {links.doc.label}
        </Link>
      ) : null}
      <Link href={links.brief.href} className={className}>
        {links.brief.label}
      </Link>
    </div>
  );
}

function isImage(mime: string | null) {
  return Boolean(mime && mime.startsWith("image/"));
}

function chatQuoteLinks(
  audience: "staff" | "client",
  quoteId: string,
  role: string | null | undefined,
  shareHref: string | null,
) {
  if (audience === "client") {
    return {
      doc: shareHref ? { href: shareHref, label: "Смета" } : null,
      brief: { href: `/client?brief=${encodeURIComponent(quoteId)}`, label: "ТЗ" },
    };
  }
  const opensConstructor = canManageQuotes(role);
  const opensBrief =
    canEditSpec(role) || canEditBrief(role) || canEditQuoteSchedule(role);
  return {
    doc: opensConstructor
      ? { href: `/quotes/${quoteId}`, label: "Смета" }
      : { href: `/quotes/${quoteId}/spec`, label: "Спека" },
    brief: {
      href: opensBrief
        ? `/quotes/${quoteId}?tab=main`
        : `/calendar?quote=${encodeURIComponent(quoteId)}`,
      label: "ТЗ",
    },
  };
}

export function EventChat({
  quoteId,
  entryId,
  title,
  audience,
  onClose,
  presentation = "modal",
  showBack = true,
  onActivity,
}: {
  quoteId?: string;
  entryId?: string;
  title: string;
  audience: "staff" | "client";
  onClose: () => void;
  presentation?: "modal" | "pane";
  showBack?: boolean;
  onActivity?: () => void;
}) {
  const base = entryId
    ? `/api/calendar/entries/${entryId}/comments`
    : audience === "staff"
      ? `/api/quotes/${quoteId}/comments`
      : `/api/client/quotes/${quoteId}/comments`;
  const [phase, setPhase] = useState<EventChatPhase>("open");
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [lightbox, setLightbox] = useState<{ url: string; name: string } | null>(null);
  const [shareHref, setShareHref] = useState<string | null>(null);
  const { data: session, status: sessionStatus } = useSession();
  const role = session?.user?.role;
  const listRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const sendLatest = useRef<() => void>(() => {});
  const detachSend = useRef<(() => void) | null>(null);
  const onActivityRef = useRef(onActivity);
  useLayoutEffect(() => {
    onActivityRef.current = onActivity;
  });
  const shareable = audience === "client" && Boolean(quoteId);

  async function load() {
    await applyChat(await fetch(base));
  }

  async function applyChat(res: Response) {
    if (!res.ok) {
      setError("Чат не открылся");
      return;
    }
    const data = (await res.json()) as Payload;
    setPhase(data.phase);
    setMessages(data.messages);
    setError("");
    if (audience === "staff") {
      void fetch("/api/chats/seen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entryId ? { entryId } : { quoteId }),
      })
        .then(() => onActivityRef.current?.())
        .catch(() => undefined);
    }
  }

  useEffect(() => {
    if (!shareable) return;
    let cancelled = false;
    void fetch("/api/client/session")
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          quotes?: Array<{ id: string; href: string | null }>;
        };
        const row = data.quotes?.find((quote) => quote.id === quoteId);
        if (!cancelled) setShareHref(row?.href ?? null);
      })
      .catch(() => {
        if (!cancelled) setShareHref(null);
      });
    return () => {
      cancelled = true;
    };
  }, [shareable, quoteId]);

  const onPolledChat = useEffectEvent((res: Response) => applyChat(res));

  useEffect(() => {
    const poll = () => void fetch(base).then((res) => onPolledChat(res));
    poll();
    const timer = window.setInterval(poll, 8000);
    return () => window.clearInterval(timer);
  }, [base]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (lightbox) {
        setLightbox(null);
        return;
      }
      onClose();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [lightbox, onClose]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function pickFile(next: File | null) {
    if (preview) URL.revokeObjectURL(preview);
    setFile(next);
    setPreview(next && next.type.startsWith("image/") ? URL.createObjectURL(next) : null);
  }

  function focusDraft() {
    draftRef.current?.focus({ preventScroll: true });
  }

  async function send() {
    const body = text.trim();
    if (busyRef.current || phase !== "open" || (!body && !file)) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    // Жест отправки ещё жив: вернуть каретку, пока iOS не успел спрятать клавиатуру.
    focusDraft();
    try {
      const form = new FormData();
      form.set("body", body);
      if (file) form.set("file", file);
      const res = await fetch(base, { method: "POST", body: form });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error || "Не удалось отправить");
        return;
      }
      setText("");
      pickFile(null);
      if (draftRef.current) draftRef.current.style.height = "auto";
      await load();
    } catch {
      setError("Не удалось отправить");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  useLayoutEffect(() => {
    sendLatest.current = () => {
      void send();
    };
  });

  const bindSendButton = useCallback((node: HTMLButtonElement | null) => {
    detachSend.current?.();
    detachSend.current = null;
    if (!node) return;
    const keepFocus = (event: TouchEvent) => {
      if (node.disabled) return;
      event.preventDefault();
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (node.disabled) return;
      const touch = event.changedTouches[0];
      if (!touch) return;
      const rect = node.getBoundingClientRect();
      const inside =
        touch.clientX >= rect.left &&
        touch.clientX <= rect.right &&
        touch.clientY >= rect.top &&
        touch.clientY <= rect.bottom;
      if (!inside) return;
      event.preventDefault();
      sendLatest.current();
    };
    node.addEventListener("touchstart", keepFocus, { passive: false });
    node.addEventListener("touchend", onTouchEnd);
    detachSend.current = () => {
      node.removeEventListener("touchstart", keepFocus);
      node.removeEventListener("touchend", onTouchEnd);
    };
  }, []);

  const subtitle =
    phase === "archived"
      ? "архив · только текст"
      : "завершено · только чтение";

  useEffect(() => {
    if (presentation !== "pane" || !showBack) return;
    const panelNode = panelRef.current;
    if (!panelNode) return;
    const start = { x: 0, y: 0, armed: false };
    function mobileThread() {
      const layout = document.documentElement.dataset.layout;
      if (layout === "desktop") return false;
      if (layout === "mobile") return true;
      return window.matchMedia("(max-width: 767px)").matches;
    }
    function onStart(event: TouchEvent) {
      if (!mobileThread()) return;
      const target = event.target;
      if (target instanceof Element && target.closest("textarea, input, button, a")) return;
      const touch = event.changedTouches[0];
      if (!touch) return;
      start.x = touch.clientX;
      start.y = touch.clientY;
      start.armed = true;
    }
    function onEnd(event: TouchEvent) {
      if (!start.armed) return;
      start.armed = false;
      const touch = event.changedTouches[0];
      if (!touch) return;
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (dx < -72 && Math.abs(dx) > Math.abs(dy) * 1.4) onClose();
    }
    panelNode.addEventListener("touchstart", onStart, { passive: true });
    panelNode.addEventListener("touchend", onEnd);
    return () => {
      panelNode.removeEventListener("touchstart", onStart);
      panelNode.removeEventListener("touchend", onEnd);
    };
  }, [presentation, showBack, onClose]);

  const panel = (
    <div className="event-chat-panel" ref={panelRef}>
      <header className="event-chat-header flex shrink-0 flex-nowrap items-center gap-2 border-b border-[var(--line)] bg-[var(--panel)] px-2 py-2">
        {showBack ? (
          <button
            type="button"
            onClick={onClose}
            className="inline-flex size-10 items-center justify-center rounded-md text-[var(--ink)] hover:bg-[var(--header-hover)]"
            aria-label="Назад"
          >
            <IconChevronLeft size={ICON_SIZE.lg} />
          </button>
        ) : (
          <span className="w-2 shrink-0" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-medium leading-tight">{title}</h2>
          {phase !== "open" ? (
            <p className="truncate text-xs text-[var(--muted)]">{subtitle}</p>
          ) : null}
        </div>
        {quoteId && (audience === "client" || sessionStatus !== "loading") ? (
          <ChatHeaderLinks
            links={chatQuoteLinks(
              audience,
              quoteId,
              role,
              shareable ? shareHref : null,
            )}
          />
        ) : null}
      </header>

      <div
        ref={listRef}
        className={`min-h-0 flex-1 overflow-y-auto px-3 py-3 ${
          phase === "open" ? "" : "bg-[var(--panel)]"
        }`}
        style={
          phase === "open"
            ? {
                backgroundImage:
                  "radial-gradient(circle, color-mix(in srgb, var(--muted) 22%, transparent) 1px, transparent 1px)",
                backgroundSize: "18px 18px",
              }
            : undefined
        }
      >
        {messages.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-[var(--muted)]">Сообщений пока нет</p>
        ) : (
          messages.map((message, index) => {
            const prev = messages[index - 1];
            const showDay = !prev || !sameDay(prev.createdAt, message.createdAt);
            const grouped =
              prev &&
              !showDay &&
              prev.mine === message.mine &&
              prev.author.id === message.author.id &&
              new Date(message.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60 * 1000;
            const fileUrl = `${base}/${message.id}/file`;
            return (
              <div key={message.id}>
                {showDay ? (
                  <p className="my-3 text-center text-xs text-[var(--muted)]">{dayLabel(message.createdAt)}</p>
                ) : null}
                <article
                  className={`flex ${message.mine ? "justify-end" : "justify-start"} ${grouped ? "mt-0.5" : "mt-2"}`}
                >
                  <div
                    className={`max-w-[78%] px-2.5 py-1.5 text-sm ${
                      message.mine
                        ? phase === "open"
                          ? "rounded-2xl rounded-br-md bg-[var(--accent)] text-white"
                          : "rounded-2xl rounded-br-md bg-[var(--line)] text-[var(--ink)]"
                        : "rounded-2xl rounded-bl-md border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)]"
                    }`}
                  >
                    {!message.mine && !grouped ? (
                      <p className="mb-0.5 text-xs font-medium text-[var(--accent)]">
                        {message.author.name}
                      </p>
                    ) : null}
                    {message.body ? <p className="whitespace-pre-wrap break-words">{message.body}</p> : null}
                    {message.hasFile && isImage(message.fileMime) ? (
                      <button
                        type="button"
                        className="mt-1 block overflow-hidden rounded-lg"
                        onClick={() =>
                          setLightbox({ url: fileUrl, name: message.fileName || "Фото" })
                        }
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={fileUrl}
                          alt={message.fileName || "Фото"}
                          className="max-h-56 max-w-full object-contain"
                        />
                      </button>
                    ) : null}
                    {message.hasFile && !isImage(message.fileMime) ? (
                      <a
                        href={fileUrl}
                        className={`mt-1 flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${
                          message.mine && phase === "open"
                            ? "bg-black/15 text-white"
                            : "bg-[var(--bg)] text-[var(--ink)]"
                        }`}
                      >
                        <IconPaperclip className="shrink-0" />
                        <span className="min-w-0 truncate">{message.fileName || "Файл"}</span>
                      </a>
                    ) : null}
                    {message.filePurged ? (
                      <p className="mt-1 text-xs opacity-70">Файл удалён</p>
                    ) : null}
                    <p
                      className={`mt-0.5 text-right text-[10px] tabular-nums ${
                        message.mine && phase === "open" ? "text-white/75" : "text-[var(--muted)]"
                      }`}
                    >
                      {timeLabel(message.createdAt)}
                    </p>
                  </div>
                </article>
              </div>
            );
          })
        )}
      </div>

      {phase === "open" ? (
        <form
          className="event-chat-compose shrink-0 border-t border-[var(--line)] bg-[var(--panel)] px-2 py-2"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          {error ? <p className="mb-1 px-2 text-xs text-[var(--danger)]">{error}</p> : null}
          {file ? (
            <div className="mb-2 flex items-center gap-2 px-2">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="" className="size-12 rounded-md object-cover" />
              ) : (
                <span className="inline-flex size-12 items-center justify-center rounded-md bg-[var(--bg)] text-[var(--muted)]">
                  <IconPaperclip size={ICON_SIZE.lg} />
                </span>
              )}
              <span className="min-w-0 flex-1 truncate text-xs">{file.name}</span>
              <button type="button" className="text-xs text-[var(--muted)]" onClick={() => pickFile(null)}>
                убрать
              </button>
            </div>
          ) : null}
          <div className="flex min-w-0 items-end gap-1.5">
            <input
              ref={fileRef}
              type="file"
              accept={FILE_ACCEPT}
              className="hidden"
              onChange={(event) => {
                pickFile(event.target.files?.[0] ?? null);
                event.target.value = "";
              }}
            />
            <button
              type="button"
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-[var(--muted)] hover:text-[var(--ink)]"
              aria-label="Прикрепить файл"
              onClick={() => fileRef.current?.click()}
            >
              <IconPaperclip size={ICON_SIZE.lg} />
            </button>
            <textarea
              ref={draftRef}
              rows={1}
              className="max-h-28 min-h-10 min-w-0 flex-1 resize-none rounded-2xl border border-[var(--line)] bg-[var(--field-bg)] px-3 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
              placeholder="Написать сообщение"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                const el = event.target;
                el.style.height = "auto";
                el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void send();
                }
              }}
            />
            <button
              ref={bindSendButton}
              type="button"
              disabled={busy || (!text.trim() && !file)}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-[var(--accent)] text-white disabled:opacity-40"
              aria-label="Отправить"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void send()}
            >
              <IconSend size={ICON_SIZE.lg} />
            </button>
          </div>
        </form>
      ) : (
        <div className="event-chat-compose shrink-0 border-t border-[var(--line)] bg-[var(--panel)] px-4 py-3 text-center text-sm text-[var(--muted)]">
          {error ? <p className="mb-1 text-[var(--danger)]">{error}</p> : null}
          {phase === "archived"
            ? "Архив. Файлы удалены, остался текст."
            : "Мероприятие завершено. Писать нельзя."}
        </div>
      )}

      {lightbox ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4"
          onClick={() => setLightbox(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightbox.url}
            alt={lightbox.name}
            className="max-h-[85dvh] max-w-full object-contain"
          />
        </div>
      ) : null}
    </div>
  );

  if (presentation === "pane") {
    return (
      <section className="event-chat is-pane" aria-label={title}>
        {panel}
      </section>
    );
  }

  const node = (
    <div className="event-chat" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="event-chat-dim" aria-label="Назад" onClick={onClose} />
      {panel}
    </div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(node, document.body);
}
