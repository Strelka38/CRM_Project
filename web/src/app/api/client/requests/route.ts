import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { currentClientId } from "@/lib/client-session";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { notifyManagersOfQuoteRequest } from "@/lib/notifications";
import { UPLOAD_ROOT } from "@/lib/uploads";

const ALLOWED = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

export async function POST(req: NextRequest) {
  await ensureQuoteSchemaColumns();
  const accountId = await currentClientId();
  if (!accountId) return NextResponse.json({ error: "Нужно войти" }, { status: 401 });
  const account = await prisma.clientAccount.findUnique({ where: { id: accountId } });
  if (!account) return NextResponse.json({ error: "Нужно войти" }, { status: 401 });

  const form = await req.formData();
  const body = String(form.get("body") ?? "").trim();
  if (!body) return NextResponse.json({ error: "Напишите, что нужно" }, { status: 400 });
  const eventWhen = String(form.get("eventWhen") ?? "").trim();
  const eventDateRaw = String(form.get("eventDate") ?? "").trim();
  const eventEndRaw = String(form.get("eventEndDate") ?? "").trim();
  let eventDate = /^\d{4}-\d{2}-\d{2}$/.test(eventDateRaw)
    ? new Date(`${eventDateRaw}T00:00:00.000Z`)
    : null;
  let eventEndDate = /^\d{4}-\d{2}-\d{2}$/.test(eventEndRaw)
    ? new Date(`${eventEndRaw}T00:00:00.000Z`)
    : null;
  if (eventDate && eventEndDate && eventEndDate < eventDate) {
    const swap = eventDate;
    eventDate = eventEndDate;
    eventEndDate = swap;
  }
  if (eventEndDate && !eventDate) {
    eventDate = eventEndDate;
    eventEndDate = null;
  }
  const contact = String(form.get("contact") ?? "").trim();
  const created = await prisma.quoteRequest.create({
    data: {
      body,
      eventWhen,
      eventDate,
      eventEndDate,
      contact,
      clientAccountId: account.id,
    },
  });
  for (const value of form.getAll("file")) {
    if (!(value instanceof File) || value.size <= 0) continue;
    if (!ALLOWED.has(value.type) || value.size > 15 * 1024 * 1024) continue;
    const ext = path.extname(value.name).slice(0, 8);
    const dir = path.join(UPLOAD_ROOT, "requests", created.id);
    await mkdir(dir, { recursive: true });
    const filename = `${Date.now()}-${randomBytes(6).toString("hex")}${ext}`;
    await writeFile(path.join(dir, filename), Buffer.from(await value.arrayBuffer()));
    await prisma.quoteRequestFile.create({
      data: {
        requestId: created.id,
        filename: value.name || filename,
        mimeType: value.type,
        size: value.size,
        storagePath: path.join("requests", created.id, filename),
      },
    });
  }
  await notifyManagersOfQuoteRequest({
    requestId: created.id,
    title: "Заявка на просчёт",
    body: `${account.name || account.email}: ${body.slice(0, 200)}`,
    origin: req.nextUrl.origin,
  });
  return NextResponse.json({ id: created.id });
}
