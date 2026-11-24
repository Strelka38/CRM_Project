import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { formatYearMonthLabel, parseYearMonth } from "@/lib/period";
import { requireSession } from "@/lib/session";

function irkutskPeriodYm(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Irkutsk",
    year: "numeric",
    month: "2-digit",
  })
    .format(date)
    .slice(0, 7);
}

export type PayrollHistoryKind =
  | "STAFF_MONTH"
  | "ADVANCE"
  | "BONUS"
  | "PENALTY"
  | "COMPENSATION"
  | "OTHER";

const KIND_LABEL: Record<PayrollHistoryKind, string> = {
  STAFF_MONTH: "Зарплата",
  ADVANCE: "Аванс",
  BONUS: "Премия",
  PENALTY: "Штраф",
  COMPENSATION: "Компенсация",
  OTHER: "Выплата",
};

export async function GET() {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const [advances, payouts] = await Promise.all([
      prisma.timesheetAdvance.findMany({
        where: { userId },
        orderBy: { issuedAt: "desc" },
      }),
      prisma.payout.findMany({
        where: { userId, paid: true, voided: false },
        orderBy: { paidAt: "desc" },
      }),
    ]);

    const items = [
      ...payouts.map((row) => {
        const kind: PayrollHistoryKind = row.sourceKey.startsWith("compensation:")
          ? "COMPENSATION"
          : row.kind === "STAFF_MONTH"
            ? "STAFF_MONTH"
            : "OTHER";
        return {
          id: row.id,
          kind,
          title: KIND_LABEL[kind],
          amount: row.amount,
          at: (row.paidAt ?? row.updatedAt).toISOString(),
          periodYm: row.periodYm,
          periodLabel: formatYearMonthLabel(parseYearMonth(row.periodYm)),
          download: kind === "STAFF_MONTH",
        };
      }),
      ...advances.map((row) => {
        const kind: PayrollHistoryKind =
          row.kind === "BONUS" || row.kind === "PENALTY" ? row.kind : "ADVANCE";
        const periodYm = irkutskPeriodYm(row.issuedAt);
        return {
          id: row.id,
          kind,
          title: KIND_LABEL[kind],
          amount: row.amount,
          at: row.issuedAt.toISOString(),
          periodYm,
          periodLabel: formatYearMonthLabel(parseYearMonth(periodYm)),
          download: false,
        };
      }),
    ].sort((a, b) => b.at.localeCompare(a.at));

    return NextResponse.json({ items });
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("GET /api/me/payroll/history", e);
    return NextResponse.json(
      { error: "Не удалось загрузить историю" },
      { status: 500 },
    );
  }
}
