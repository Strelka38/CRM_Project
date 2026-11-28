import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireManager } from "@/lib/session";
import { applyStructureToQuote } from "@/lib/quote-clone";
import { MAX_QUOTE_ZONES } from "@/lib/quote-structure";
import {
  applyCatalogMatches,
  parseArtemWorkbook,
  type QuoteImportSource,
} from "@/lib/quote-excel-import";

const MAX_BYTES = 20 * 1024 * 1024;
const ALLOWED_EXT = /\.(xlsx|xlsm)$/i;

function readSource(raw: FormDataEntryValue | null): QuoteImportSource | undefined {
  if (raw === "golova" || raw === "excel") return raw;
  return undefined;
}

function readCashless(raw: FormDataEntryValue | null): boolean | undefined {
  if (typeof raw !== "string" || raw === "") return undefined;
  if (raw === "0" || raw === "false" || raw === "cash") return false;
  if (raw === "1" || raw === "true" || raw === "cashless") return true;
  return undefined;
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  await requireManager();
  const { id } = await ctx.params;

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size <= 0) {
    return NextResponse.json({ error: "Нужен файл .xlsx" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "Файл больше 20 МБ" }, { status: 400 });
  }
  const fileName = file.name || "файл.xlsx";
  if (!ALLOWED_EXT.test(fileName)) {
    return NextResponse.json({ error: "Нужен файл .xlsx или .xlsm" }, { status: 400 });
  }
  const mode = form.get("mode") === "append" ? "append" : "replace";

  const buf = Buffer.from(await file.arrayBuffer());
  let parsed;
  try {
    parsed = await parseArtemWorkbook(buf, {
      fileName,
      source: readSource(form.get("source")),
      cashless: readCashless(form.get("cashless")),
    });
  } catch (error) {
    console.error("import into quote", fileName, error);
    return NextResponse.json({ error: "Не удалось прочитать Excel-файл" }, { status: 400 });
  }
  if (parsed.itemCount === 0) {
    return NextResponse.json({ error: "Нет позиций с количеством больше 0" }, { status: 400 });
  }

  const catalog = await prisma.catalogItem.findMany({
    where: { active: true },
    select: { id: true, name: true },
  });
  const { structure, unmatched } = applyCatalogMatches(parsed.structure, catalog);
  const applied = await applyStructureToQuote({ quoteId: id, structure, mode });
  if (!applied) {
    return NextResponse.json({ error: "Смета не найдена" }, { status: 404 });
  }
  if (applied.error) {
    return NextResponse.json({ error: applied.error }, { status: 409 });
  }

  const warning =
    applied.folded.length > 0
      ? `Вкладок больше ${MAX_QUOTE_ZONES}. Листы «${applied.folded.join("», «")}» собраны в одну вкладку «Остальное».`
      : "";

  return NextResponse.json({
    itemCount: parsed.itemCount,
    unmatched: unmatched.length,
    warnings: [...parsed.warnings, ...(warning ? [warning] : [])],
    folded: applied.folded,
  });
}
