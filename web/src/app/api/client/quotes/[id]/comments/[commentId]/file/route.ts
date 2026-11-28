import { readFile } from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { clientOwnsQuote } from "@/lib/client-quote";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { resolveUploadPath } from "@/lib/uploads";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; commentId: string }> },
) {
  await ensureQuoteSchemaColumns();
  const { id, commentId } = await params;
  const access = await clientOwnsQuote(id);
  if (!access?.eventChat) return NextResponse.json({ error: "Нет доступа" }, { status: 404 });

  const comment = await prisma.quoteComment.findFirst({
    where: { id: commentId, quoteId: id },
    select: { imagePath: true, imageMime: true, imageName: true },
  });
  if (!comment?.imagePath || !comment.imageMime) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    const data = await readFile(resolveUploadPath(comment.imagePath));
    const filename = comment.imageName || "image";
    return new NextResponse(data, {
      headers: {
        "Content-Type": comment.imageMime,
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(filename)}`,
        "Content-Length": String(data.byteLength),
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
}
