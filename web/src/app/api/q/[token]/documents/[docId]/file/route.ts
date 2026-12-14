import { readFile } from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { canDownloadQrEquipmentDocument } from "@/lib/public-access-policy";
import { staffSessionView } from "@/lib/qr-document-access";
import { resolveUploadPath } from "@/lib/uploads";

export async function GET(
  _req: NextRequest,
  {
    params,
  }: { params: Promise<{ token: string; docId: string }> },
) {
  const session = await auth();
  const viewer = await staffSessionView(session?.user?.id);
  if (!canDownloadQrEquipmentDocument(viewer)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { token, docId } = await params;
    const unit = await prisma.equipmentUnit.findFirst({
      where: { qrToken: token, active: true },
      select: {
        catalogItemId: true,
        catalogItem: { select: { active: true } },
      },
    });
    if (!unit || !unit.catalogItem.active) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const doc = await prisma.equipmentDocument.findFirst({
      where: { id: docId, catalogItemId: unit.catalogItemId },
    });
    if (!doc) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const abs = resolveUploadPath(doc.storagePath);
    const data = await readFile(abs);
    return new NextResponse(data, {
      headers: {
        "Content-Type": doc.mimeType,
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(doc.filename)}`,
        "Content-Length": String(doc.size),
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
}
