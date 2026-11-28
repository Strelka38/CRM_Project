import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { requireManager } from "@/lib/session";

export async function GET() {
  await requireManager();
  await ensureQuoteSchemaColumns();
  const count = await prisma.quoteRequest.count({ where: { seenAt: null } });
  return NextResponse.json({ count });
}
