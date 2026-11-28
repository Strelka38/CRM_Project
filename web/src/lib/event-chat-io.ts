import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  chatWriteError,
  eventChatPhase,
  type EventChatPhase,
} from "@/lib/event-chat";
import {
  isAllowedMime,
  isSafeUploadId,
  MAX_UPLOAD_BYTES,
  resolveUploadMime,
  saveQuoteUpload,
  saveTaskChatUpload,
  deleteUploadFile,
} from "@/lib/uploads";

export const chatCommentSelect = {
  id: true,
  body: true,
  imagePath: true,
  imageMime: true,
  imageName: true,
  filePurged: true,
  createdAt: true,
  author: { select: { id: true, name: true, role: true } },
  clientAccount: { select: { id: true, name: true, email: true } },
} as const;

type ChatRow = {
  id: string;
  body: string;
  imagePath: string | null;
  imageMime: string | null;
  imageName: string | null;
  filePurged: boolean;
  createdAt: Date;
  author: { id: string; name: string; role: string } | null;
  clientAccount: { id: string; name: string; email: string } | null;
};

export function chatAuthor(row: Pick<ChatRow, "author" | "clientAccount">) {
  if (row.author) return row.author;
  const name = row.clientAccount?.name.trim() || row.clientAccount?.email || "Клиент";
  return { id: row.clientAccount?.id ?? "client", name, role: "CLIENT" };
}

export function serializeChatMessage(row: ChatRow, mine: boolean) {
  return {
    id: row.id,
    body: row.body,
    hasFile: Boolean(row.imagePath),
    filePurged: row.filePurged,
    fileMime: row.imageMime,
    fileName: row.imageName,
    createdAt: row.createdAt.toISOString(),
    mine,
    author: chatAuthor(row),
  };
}

export async function quoteChatPhase(quoteId: string): Promise<EventChatPhase | null> {
  const quote = await prisma.quote.findUnique({
    where: { id: quoteId },
    select: { lifecycle: true, completedAt: true },
  });
  if (!quote) return null;
  return eventChatPhase(quote);
}

/** Снимает файлы, когда с завершения прошёл месяц. Текст сообщений не трогает. */
export async function purgeArchivedChatFiles(quoteId: string) {
  const rows = await prisma.quoteComment.findMany({
    where: { quoteId, imagePath: { not: null } },
    select: { id: true, imagePath: true },
  });
  for (const row of rows) {
    if (row.imagePath) await deleteUploadFile(row.imagePath);
    await prisma.quoteComment.update({
      where: { id: row.id },
      data: { imagePath: null, imageMime: null, filePurged: true },
    });
  }
}

export async function listEventChat(
  quoteId: string,
  mine: (row: ChatRow) => boolean,
) {
  const phase = await quoteChatPhase(quoteId);
  if (!phase) return null;
  if (phase === "archived") await purgeArchivedChatFiles(quoteId);
  const comments = await prisma.quoteComment.findMany({
    where: { quoteId },
    orderBy: { createdAt: "asc" },
    select: chatCommentSelect,
  });
  return {
    phase,
    messages: comments.map((row) => serializeChatMessage(row, mine(row))),
  };
}

export type IncomingChat =
  | {
      ok: true;
      body: string;
      imagePath: string | null;
      imageMime: string | null;
      imageName: string | null;
    }
  | { ok: false; status: number; error: string };

type ChatDraft =
  | {
      ok: true;
      body: string;
      file: { mime: string; name: string; data: Buffer } | null;
    }
  | { ok: false; status: number; error: string };

async function readChatDraft(req: NextRequest): Promise<ChatDraft> {
  const contentType = req.headers.get("content-type") || "";
  let bodyText = "";
  let file: { mime: string; name: string; data: Buffer } | null = null;

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    bodyText = String(form.get("body") ?? "").trim();
    const raw = form.get("file") ?? form.get("image");
    if (raw instanceof File && raw.size > 0) {
      const mime = resolveUploadMime(raw);
      if (!mime || !isAllowedMime(mime)) {
        return {
          ok: false,
          status: 400,
          error: "Можно прикрепить фото, PDF или Excel",
        };
      }
      if (raw.size > MAX_UPLOAD_BYTES) {
        return { ok: false, status: 400, error: "Файл больше 15 МБ" };
      }
      file = {
        mime,
        name: raw.name || "file",
        data: Buffer.from(await raw.arrayBuffer()),
      };
    }
  } else {
    const parsed = z.object({ body: z.string().trim().max(4000) }).parse(await req.json());
    bodyText = parsed.body;
  }

  if (bodyText.length > 4000) {
    return { ok: false, status: 400, error: "Сообщение слишком длинное" };
  }
  if (!bodyText && !file) {
    return { ok: false, status: 400, error: "Напишите сообщение или прикрепите файл" };
  }
  return { ok: true, body: bodyText, file };
}

function draftToIncoming(
  draft: Extract<ChatDraft, { ok: true }>,
  saved: { storagePath: string } | null,
): IncomingChat {
  return {
    ok: true,
    body: draft.body,
    imagePath: saved?.storagePath ?? null,
    imageMime: draft.file?.mime ?? null,
    imageName: draft.file ? draft.file.name : null,
  };
}

export async function readIncomingChat(
  req: NextRequest,
  quoteId: string,
): Promise<IncomingChat> {
  const phase = await quoteChatPhase(quoteId);
  if (!phase) return { ok: false, status: 404, error: "Мероприятие не найдено" };
  const blocked = chatWriteError(phase);
  if (blocked) return { ok: false, status: 403, error: blocked };

  const draft = await readChatDraft(req);
  if (!draft.ok) return draft;
  const saved = draft.file
    ? await saveQuoteUpload(quoteId, draft.file.mime, draft.file.data)
    : null;
  return draftToIncoming(draft, saved);
}

export async function listEntryChat(
  entryId: string,
  mine: (row: ChatRow) => boolean,
) {
  const entry = await prisma.calendarEntry.findUnique({
    where: { id: entryId },
    select: { id: true, kind: true, title: true },
  });
  if (!entry || entry.kind !== "TASK") return null;
  const comments = await prisma.quoteComment.findMany({
    where: { calendarEntryId: entryId },
    orderBy: { createdAt: "asc" },
    select: chatCommentSelect,
  });
  return {
    phase: "open" as const,
    title: entry.title.trim() || "Задача",
    messages: comments.map((row) => serializeChatMessage(row, mine(row))),
  };
}

export async function readIncomingEntryChat(
  req: NextRequest,
  entryId: string,
): Promise<IncomingChat> {
  if (!isSafeUploadId(entryId)) {
    return { ok: false, status: 404, error: "Задача не найдена" };
  }
  const entry = await prisma.calendarEntry.findUnique({
    where: { id: entryId },
    select: { id: true, kind: true },
  });
  if (!entry || entry.kind !== "TASK") {
    return { ok: false, status: 404, error: "Задача не найдена" };
  }
  const draft = await readChatDraft(req);
  if (!draft.ok) return draft;
  const saved = draft.file
    ? await saveTaskChatUpload(entryId, draft.file.mime, draft.file.data)
    : null;
  return draftToIncoming(draft, saved);
}
