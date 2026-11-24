import { createHash, randomBytes } from "node:crypto";
import { prisma } from "./db";
import { getChannelSecrets } from "./channel-settings";
import { ensureQuoteSchemaColumns } from "./ensure-schema";
import { sendGmailSmtp } from "./gmail-smtp";

const TTL_MS = 48 * 60 * 60 * 1000;

export type EmailSendStatus =
  | { status: "sent" }
  | { status: "unconfigured" }
  | { status: "failed"; error: string };

export function requestOrigin(req: Request): string {
  const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "")
    .split(",")[0]
    .trim();
  const protoHeader = (req.headers.get("x-forwarded-proto") || "").split(",")[0].trim();
  if (host && host !== "0.0.0.0") {
    const local =
      host.startsWith("localhost") ||
      host.startsWith("127.") ||
      host.startsWith("192.168.") ||
      host.startsWith("10.") ||
      host.startsWith("[::1]");
    const proto = protoHeader || (local ? "http" : "https");
    return `${proto}://${host}`;
  }
  return (process.env.AUTH_URL || "http://localhost:3000").replace(/\/$/, "");
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function issueEmailConfirmation(opts: {
  userId: string;
  origin: string;
  /** Сбросить «подтверждена», пока сотрудник не откроет новую ссылку. */
  invalidate?: boolean;
}): Promise<EmailSendStatus> {
  await ensureQuoteSchemaColumns();
  const secrets = await getChannelSecrets();
  if (!secrets.gmailUser || !secrets.gmailAppPassword) {
    if (opts.invalidate) {
      await prisma.user.update({
        where: { id: opts.userId },
        data: {
          emailVerifiedAt: null,
          emailConfirmHash: "",
          emailConfirmExpires: null,
        },
      });
    }
    return { status: "unconfigured" };
  }

  const user = await prisma.user.findUnique({
    where: { id: opts.userId },
    select: { id: true, email: true, name: true, emailVerifiedAt: true },
  });
  if (!user?.email) return { status: "failed", error: "У сотрудника нет почты" };

  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + TTL_MS);
  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerifiedAt: opts.invalidate ? null : user.emailVerifiedAt,
      emailConfirmHash: hashToken(token),
      emailConfirmExpires: expires,
    },
  });

  const link = `${opts.origin.replace(/\/$/, "")}/confirm-email?token=${encodeURIComponent(token)}`;
  const text = [
    `Здравствуйте, ${user.name || "коллега"}.`,
    "",
    `Подтвердите адрес ${user.email} — так CRM знает, что почта сотрудника настоящая.`,
    "",
    link,
    "",
    "Ссылка действует 48 часов. Если вы не ждали это письмо, ничего делать не нужно.",
  ].join("\n");

  try {
    await sendGmailSmtp({
      user: secrets.gmailUser,
      appPassword: secrets.gmailAppPassword,
      to: user.email,
      subject: "Подтвердите почту в CRM",
      text,
    });
    return { status: "sent" };
  } catch (err) {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerifiedAt: opts.invalidate ? null : user.emailVerifiedAt,
        emailConfirmHash: "",
        emailConfirmExpires: null,
      },
    });
    const error = err instanceof Error ? err.message : "Не удалось отправить письмо";
    return { status: "failed", error };
  }
}

export async function confirmEmailToken(
  token: string,
): Promise<{ ok: true; email: string } | { ok: false }> {
  const raw = token.trim();
  if (raw.length < 20) return { ok: false };
  await ensureQuoteSchemaColumns();
  const user = await prisma.user.findFirst({
    where: { emailConfirmHash: hashToken(raw) },
    select: { id: true, email: true, emailConfirmExpires: true },
  });
  if (!user?.emailConfirmExpires || user.emailConfirmExpires.getTime() < Date.now()) {
    return { ok: false };
  }
  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerifiedAt: new Date(),
      emailConfirmHash: "",
      emailConfirmExpires: null,
    },
  });
  return { ok: true, email: user.email };
}
