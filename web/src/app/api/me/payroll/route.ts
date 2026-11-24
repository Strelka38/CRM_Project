import { NextRequest, NextResponse } from "next/server";
import { buildPayrollWorkbook } from "@/lib/export/payroll-excel";
import { buildPayrollReport } from "@/lib/payroll-report";
import { assertPayeeInViewerScope } from "@/lib/finance-grant";
import { requirePaymentsAccess, requireSession } from "@/lib/session";

export async function GET(req: NextRequest) {
  try {
    const session = await requireSession();
    let userId = session.user.id;
    const requested = req.nextUrl.searchParams.get("userId");
    if (requested && requested !== session.user.id) {
      await requirePaymentsAccess();
      await assertPayeeInViewerScope(session.user.id, requested);
      userId = requested;
    }
    const payload = await buildPayrollReport(userId, {
      period: req.nextUrl.searchParams.get("period"),
      ym: req.nextUrl.searchParams.get("ym"),
    });
    if (req.nextUrl.searchParams.get("format") === "xlsx") {
      const buf = await buildPayrollWorkbook(payload);
      const stamp = payload.period.ym || "period";
      const filename = `payroll-${stamp}.xlsx`;
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
    }
    return NextResponse.json(payload);
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("GET /api/me/payroll", e);
    return NextResponse.json(
      { error: "Не удалось загрузить зарплату" },
      { status: 500 },
    );
  }
}
