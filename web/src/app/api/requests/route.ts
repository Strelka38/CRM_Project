import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { notifyManagersOfQuoteRequest } from "@/lib/notifications";
import { requireManager } from "@/lib/session";
import { UPLOAD_ROOT } from "@/lib/uploads";

const ALLOWED = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

const requestInclude = {
  author: { select: { id: true, name: true, owners: true } },
  clientAccount: {
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      client: { select: { id: true, companyName: true } },
    },
  },
  files: { select: { id: true, filename: true, mimeType: true, size: true } },
} as const;

async function saveFile(requestId: string, file: File) {
  const mime = file.type || "application/octet-stream";
  if (!ALLOWED.has(mime)) {
    throw new Error("Файл такого типа прикрепить нельзя");
  }
  if (file.size > 15 * 1024 * 1024) throw new Error("Файл больше 15 МБ");
  const ext = path.extname(file.name).slice(0, 8);
  const dir = path.join(UPLOAD_ROOT, "requests", requestId);
  await mkdir(dir, { recursive: true });
  const filename = `${Date.now()}-${randomBytes(6).toString("hex")}${ext}`;
  const abs = path.join(dir, filename);
  await writeFile(abs, Buffer.from(await file.arrayBuffer()));
  return prisma.quoteRequestFile.create({
    data: {
      requestId,
      filename: file.name || filename,
      mimeType: mime,
      size: file.size,
      storagePath: path.join("requests", requestId, filename),
    },
  });
}

export async function GET() {
  await requireManager();
  await ensureQuoteSchemaColumns();
  const [requests, managers] = await Promise.all([
    prisma.quoteRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 400,
      include: requestInclude,
    }),
    prisma.user.findMany({
      where: { active: true, role: { in: ["ADMIN", "MANAGER"] } },
      select: { id: true, name: true, owners: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return NextResponse.json({ requests, managers });
}

export async function POST(req: NextRequest) {
  const session = await requireManager();
  await ensureQuoteSchemaColumns();
  const form = await req.formData();
  const body = String(form.get("body") ?? "").trim();
  if (!body) {
    return NextResponse.json({ error: "Напишите, в чём заявка" }, { status: 400 });
  }
  const contact = String(form.get("contact") ?? "").trim();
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
  const created = await prisma.quoteRequest.create({
    data: {
      body,
      contact,
      eventWhen,
      eventDate,
      eventEndDate,
      authorUserId: session.user.id,
    },
  });
  for (const value of form.getAll("file")) {
    if (value instanceof File && value.size > 0) await saveFile(created.id, value);
  }
  const origin = req.nextUrl.origin;
  await notifyManagersOfQuoteRequest({
    requestId: created.id,
    title: "Заявка на просчёт",
    body: body.slice(0, 240),
    origin,
  });
  const request = await prisma.quoteRequest.findUnique({
    where: { id: created.id },
    include: requestInclude,
  });
  return NextResponse.json(request);
}
