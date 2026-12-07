import { formatRuDate, startOfDay } from "@/lib/dates";

export type NotificationType =
  | "INVOICE_DUE"
  | "SYSTEM"
  | "EVENT_CREATED"
  | "EVENT_ASSIGNED"
  | "CHAT_MESSAGE"
  | "MOUNT_CONFIRMED"
  | "TASK_OPEN";

export type AppNotification = {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
  quote?: {
    id: string;
    eventName: string;
    proposalNumber: string;
  } | null;
  calendarEntry?: { id: string; title: string } | null;
};

export const NOTIFICATIONS_CHANGED = "crm:notifications-changed";

export function emitNotificationsChanged() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
}

/**
 * Shade header and in-app title. The event name when it exists.
 * Empty name stays a short label — never a bare quote number.
 */
export function eventPushTitle(eventName: string | null | undefined): string {
  const name = eventName?.trim();
  return name || "Мероприятие";
}

/**
 * Absolute in-app path opened from a push tap and from the notification list.
 * Quote kinds open that КП (`/quotes/[id]`, same as the quotes list).
 * A task opens its calendar entry; a chat opens that thread.
 */
export function notificationPath(n: {
  type: NotificationType;
  quoteId?: string | null;
  calendarEntryId?: string | null;
  quote?: { id: string } | null;
  calendarEntry?: { id: string } | null;
}): string {
  const entryId = n.calendarEntryId || n.calendarEntry?.id || "";
  const quoteId = n.quoteId || n.quote?.id || "";
  if (n.type === "CHAT_MESSAGE") {
    if (quoteId) return `/chats?quote=${quoteId}`;
    if (entryId) return `/chats?task=${entryId}`;
  }
  if (n.type === "TASK_OPEN" && entryId) return `/calendar?entry=${entryId}`;
  if (n.type === "MOUNT_CONFIRMED" && quoteId) {
    return `/quotes/${quoteId}?tab=team`;
  }
  if (n.type === "INVOICE_DUE" && quoteId) {
    return `/quotes/${quoteId}?tab=main`;
  }
  if ((n.type === "EVENT_CREATED" || n.type === "EVENT_ASSIGNED") && quoteId) {
    return `/quotes/${quoteId}`;
  }
  if (quoteId) return `/quotes/${quoteId}`;
  if (entryId) return `/calendar?entry=${entryId}`;
  return "/notifications";
}

export function notificationHref(n: AppNotification): string | null {
  if (n.type === "CHAT_MESSAGE") {
    if (n.quote) return `/chats?quote=${n.quote.id}`;
    if (n.calendarEntry) return `/chats?task=${n.calendarEntry.id}`;
    return null;
  }
  if (n.type === "TASK_OPEN" && n.calendarEntry) {
    return `/calendar?entry=${n.calendarEntry.id}`;
  }
  if (n.type === "SYSTEM" && n.title.startsWith("Заявка")) return "/requests";
  if (n.calendarEntry) return `/calendar?entry=${n.calendarEntry.id}`;
  if (!n.quote) return null;
  return notificationPath(n);
}

export function notificationLinkLabel(n: AppNotification): string {
  if (n.type === "CHAT_MESSAGE") return "Открыть чат";
  if (n.type === "TASK_OPEN") return "Открыть задачу";
  if (!n.quote) return "Открыть";
  if (n.type === "EVENT_ASSIGNED" || n.type === "MOUNT_CONFIRMED") {
    return n.quote.eventName?.trim()
      ? `Открыть «${n.quote.eventName.trim()}»`
      : "Открыть мероприятие";
  }
  return `Открыть КП №${n.quote.proposalNumber}`;
}

export type NotificationDayGroup = "today" | "yesterday" | "earlier";

export function notificationDayGroup(
  iso: string,
  now = new Date(),
): NotificationDayGroup {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "earlier";
  const diffDays = Math.round(
    (startOfDay(now).getTime() - startOfDay(d).getTime()) / 86_400_000,
  );
  if (diffDays === 0) return "today";
  if (diffDays === 1) return "yesterday";
  return "earlier";
}

export function formatNotificationTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const time = d.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const group = notificationDayGroup(iso, now);
  if (group === "today") return `сегодня, ${time}`;
  if (group === "yesterday") return `вчера, ${time}`;
  return `${formatRuDate(d)}, ${time}`;
}

export const NOTIFICATION_GROUP_LABELS: Record<NotificationDayGroup, string> = {
  today: "Сегодня",
  yesterday: "Вчера",
  earlier: "Ранее",
};

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  INVOICE_DUE: "Счёт",
  SYSTEM: "Система",
  EVENT_CREATED: "Мероприятие",
  EVENT_ASSIGNED: "Назначение",
  CHAT_MESSAGE: "Чат",
  MOUNT_CONFIRMED: "Монтаж",
  TASK_OPEN: "Задача",
};
