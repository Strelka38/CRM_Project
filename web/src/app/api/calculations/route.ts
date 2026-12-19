import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { calculationListLifecycleWhere } from "@/lib/lifecycle";
import {
  formatPeriodLabel,
  formatYearMonthLabel,
  parseListPeriod,
  parseYearMonth,
  resolveListPeriodRange,
} from "@/lib/period";
import { requireCalculationsAccess } from "@/lib/session";
import { withQuoteSchema } from "@/lib/ensure-schema";
import {
  calculationListOrderBy,
  calculationListSelect,
  calculationListTotals,
  mapCalculationListQuote,
} from "./list-query";

export async function GET(req: NextRequest) {
  try {
    const { session, firmScope } = await requireCalculationsAccess();
    const firmWhere =
      firmScope && firmScope.length
        ? { owner: { owners: { hasSome: firmScope } } }
        : {};
    const mine = req.nextUrl.searchParams.get("mine") === "1";
    const managerId = req.nextUrl.searchParams.get("manager");
    const lifecycle =
      req.nextUrl.searchParams.get("lifecycle") ?? "settlement";
    const period = parseListPeriod(req.nextUrl.searchParams.get("period"));
    const ymParam = req.nextUrl.searchParams.get("ym");

    const lifecycleWhere = calculationListLifecycleWhere(lifecycle);

    const periodRange = resolveListPeriodRange(period, ymParam);
    const periodLabel =
      period === "all"
        ? "Все периоды"
        : period === "month"
          ? formatYearMonthLabel(parseYearMonth(ymParam))
          : formatPeriodLabel(period, periodRange!.from, periodRange!.to);

    const ownerWhere = mine
      ? { ownerId: session.user.id }
      : managerId
        ? { ownerId: managerId }
        : {};

    const [quotes, managerRows] = await withQuoteSchema(() =>
      Promise.all([
        prisma.quote.findMany({
          where: {
            ...lifecycleWhere,
            ...ownerWhere,
            ...firmWhere,
            ...(periodRange
              ? { eventDate: { gte: periodRange.from, lt: periodRange.to } }
              : {}),
          },
          orderBy: calculationListOrderBy,
          select: calculationListSelect,
        }),
        prisma.quote.findMany({
          where: { ...lifecycleWhere, ...firmWhere },
          distinct: ["ownerId"],
          select: { owner: { select: { id: true, name: true, owners: true } } },
        }),
      ]),
    );

    const managers = managerRows
      .map((row) => row.owner)
      .filter((owner) => owner.name.trim())
      .sort((a, b) => a.name.localeCompare(b.name, "ru"));

    const rows = quotes.map((quote) => mapCalculationListQuote(quote));

    return NextResponse.json({
      period: {
        type: period,
        label: periodLabel,
        from: periodRange?.from.toISOString() ?? null,
        to: periodRange?.to.toISOString() ?? null,
      },
      rows,
      managers,
      totals: calculationListTotals(rows),
    });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("GET /api/calculations", e);
    return NextResponse.json(
      { error: "Не удалось загрузить калькуляции" },
      { status: 500 },
    );
  }
}
