import { readFile } from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { requireManager } from "@/lib/session";
import { UPLOAD_ROOT } from "@/lib/uploads";

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  await requireManager();
  await ensureQuoteSchemaColumns();
  const { id } = await ctx.params;
  const file = await prisma.quoteRequestFile.findUnique({ where: { id } });
  if (!file) return NextResponse.json({ error: "Файл не найден" }, { status: 404 });
  const abs = path.resolve(UPLOAD_ROOT, file.storagePath);
  if (!abs.startsWith(path.resolve(UPLOAD_ROOT))) {
    return NextResponse.json({ error: "Файл не найден" }, { status: 404 });
  }
  const bytes = await readFile(abs);
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": file.mimeType || "application/octet-stream",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    },
  });
}
