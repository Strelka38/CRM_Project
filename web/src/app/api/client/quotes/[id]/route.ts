import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { clientOwnsQuote } from "@/lib/client-quote";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { withContentRevisionBump } from "@/lib/quote-content-revision";

const patchSchema = z.object({
  clientBrief: z.string().max(8000),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await ensureQuoteSchemaColumns();
    const { id } = await params;
    const access = await clientOwnsQuote(id);
    if (!access) {
      return NextResponse.json({ error: "Нет доступа" }, { status: 404 });
    }
    const body = patchSchema.parse(await req.json());
    await prisma.quote.update({
      where: { id },
      data: withContentRevisionBump({ clientBrief: body.clientBrief }),
    });
    return NextResponse.json({ clientBrief: body.clientBrief });
  } catch (e) {
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: "Слишком длинное ТЗ" }, { status: 400 });
    }
    console.error("PATCH /api/client/quotes/[id]", e);
    return NextResponse.json({ error: "Не удалось сохранить" }, { status: 500 });
  }
}
