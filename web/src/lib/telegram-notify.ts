import { prisma } from "./db";
import { formatMoney } from "./format";
import { buildPayrollReport } from "./payroll-report";
import { formatYearMonthLabel, parseYearMonth } from "./period";
import { briefFingerprint } from "./brief-seen";
import { getChannelSecrets } from "./channel-settings";
import { telegramCall } from "./telegram-api";

const BRIEF_WAIT_MS = 20_000;
const briefTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function briefTextsDiffer(
  prev: string | null | undefined,
  next: string | null | undefined,
): boolean {
  return (prev ?? "").trim() !== (next ?? "").trim();
}

function eventLabel(eventName: string | null | undefined, proposalNumber: string) {
  const name = eventName?.trim();
  return name ? `«${name}»` : `КП №${proposalNumber}`;
}

function preview(text: string, max: number) {
  const t = text.trim().replace(/\s+/g, " ");
  if (!t) return "";
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

function taskDate(d: Date): string {
  const day = String(d.getUTCDate()).padStart(2, "0");
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${day}.${month}.${d.getUTCFullYear()}`;
}

export function eventAssignedTelegramText(opts: {
  eventName: string | null | undefined;
  proposalNumber: string;
  date?: string;
  specialtyName?: string;
}): string {
  const label = eventLabel(opts.eventName, opts.proposalNumber);
  const when = opts.date?.trim() ? ` (${opts.date.trim()})` : "";
  const role = opts.specialtyName?.trim() ? ` как ${opts.specialtyName.trim()}` : "";
  return `Вас назначили на мероприятие ${label}${when}${role}.`;
}

export function briefTelegramText(opts: {
  eventName: string | null | undefined;
  proposalNumber: string;
  date?: string;
  brief: string;
}): string {
  const label = eventLabel(opts.eventName, opts.proposalNumber);
  const when = opts.date?.trim() ? ` (${opts.date.trim()})` : "";
  const body = preview(opts.brief, 500);
  return body
    ? `Изменилось ТЗ мероприятия ${label}${when}\n\n${body}`
    : `ТЗ мероприятия ${label}${when} очищено.`;
}

export function taskAssignedTelegramText(opts: {
  title: string;
  date: Date;
  note?: string;
}): string {
  const title = opts.title.trim() || "без названия";
  const lines = [`Новая задача: ${title}`, `Дата: ${taskDate(opts.date)}`];
  const note = preview(opts.note ?? "", 240);
  if (note) lines.push(note);
  return lines.join("\n");
}

export function salaryTelegramText(opts: {
  periodLabel: string;
  issuedNow: number;
  paidTotal: number;
  monthlySalary: number;
  shifts: number;
  montage: number;
  agency: number;
}): string {
  const lines = [
    `Зарплата за ${opts.periodLabel}`,
    `Выдано: ${formatMoney(opts.issuedNow)}`,
    `Всего выдано за месяц: ${formatMoney(opts.paidTotal)}`,
    "",
    "Начислено:",
    `Оклад: ${formatMoney(opts.monthlySalary)}`,
    `Смены: ${formatMoney(opts.shifts)}`,
    `Монтаж: ${formatMoney(opts.montage)}`,
  ];
  if (opts.agency > 0) lines.push(`Агентские: ${formatMoney(opts.agency)}`);
  return lines.join("\n");
}

export async function sendTelegramText(userIds: string[], text: string): Promise<void> {
  const ids = [...new Set(userIds.filter(Boolean))];
  const body = text.trim();
  if (ids.length === 0 || !body) return;
  try {
    const secrets = await getChannelSecrets();
    if (!secrets.telegramBotToken) return;
    const users = await prisma.user.findMany({
      where: { id: { in: ids }, active: true, telegramId: { not: null } },
      select: { telegramId: true },
    });
    for (const user of users) {
      if (!user.telegramId) continue;
      await telegramCall(
        secrets.telegramBotToken,
        "sendMessage",
        secrets.workerOrigin,
        { chat_id: user.telegramId, text: body.slice(0, 3500) },
      );
    }
  } catch {
    /* Нет сети или токена — запись в CRM уже сохранена. */
  }
}

export async function notifyTelegramEventAssigned(
  userId: string,
  opts: Parameters<typeof eventAssignedTelegramText>[0],
): Promise<void> {
  await sendTelegramText([userId], eventAssignedTelegramText(opts));
}

export function scheduleBriefTelegram(quoteId: string, actorId: string) {
  const prev = briefTimers.get(quoteId);
  if (prev) clearTimeout(prev);
  const timer = setTimeout(() => {
    briefTimers.delete(quoteId);
    void deliverBriefTelegram(quoteId, actorId);
  }, BRIEF_WAIT_MS);
  timer.unref?.();
  briefTimers.set(quoteId, timer);
}

async function deliverBriefTelegram(quoteId: string, actorId: string) {
  try {
    const quote = await prisma.quote.findUnique({
      where: { id: quoteId },
      select: {
        eventName: true,
        proposalNumber: true,
        date: true,
        brief: true,
        assignments: { select: { userId: true } },
      },
    });
    if (!quote) return;
    const key = `tg.briefSent:${quoteId}`;
    const fingerprint = briefFingerprint(quote.brief);
    const saved = await prisma.appSetting.findUnique({ where: { key } });
    if (saved?.value === fingerprint) return;
    const userIds = [
      ...new Set(
        quote.assignments
          .map((row) => row.userId)
          .filter((id): id is string => Boolean(id) && id !== actorId),
      ),
    ];
    if (userIds.length > 0) {
      await sendTelegramText(
        userIds,
        briefTelegramText({
          eventName: quote.eventName,
          proposalNumber: quote.proposalNumber,
          date: quote.date,
          brief: quote.brief,
        }),
      );
    }
    await prisma.appSetting.upsert({
      where: { key },
      create: { key, value: fingerprint },
      update: { value: fingerprint },
    });
  } catch {
    /* Следующее изменение ТЗ попробует снова. */
  }
}

export async function notifyTelegramTaskAssigned(opts: {
  userIds: string[];
  title: string;
  date: Date;
  note?: string;
  exceptUserId?: string;
}): Promise<void> {
  const userIds = opts.userIds.filter((id) => id && id !== opts.exceptUserId);
  await sendTelegramText(
    userIds,
    taskAssignedTelegramText({
      title: opts.title,
      date: opts.date,
      note: opts.note,
    }),
  );
}

export async function notifySalaryTelegram(opts: {
  userId: string;
  periodYm: string;
  issuedNow: number;
  paidTotal: number;
}): Promise<void> {
  const ym = parseYearMonth(opts.periodYm);
  let text = salaryTelegramText({
    periodLabel: formatYearMonthLabel(ym),
    issuedNow: opts.issuedNow,
    paidTotal: opts.paidTotal,
    monthlySalary: 0,
    shifts: 0,
    montage: 0,
    agency: 0,
  });
  try {
    const report = await buildPayrollReport(opts.userId, {
      period: "month",
      ym: opts.periodYm,
    });
    text = salaryTelegramText({
      periodLabel: report.period.label,
      issuedNow: opts.issuedNow,
      paidTotal: opts.paidTotal,
      monthlySalary: report.monthlySalary,
      shifts: report.confirmedAssignmentsTotal,
      montage: report.confirmedMontageTotal,
      agency: report.confirmedAgencyTotal,
    });
  } catch {
    /* Короткий отчёт без расшифровки начислений. */
  }
  await sendTelegramText([opts.userId], text);
}
