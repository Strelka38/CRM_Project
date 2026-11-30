import { formatMoney } from "@/lib/format";
import { CATALOG_OWNERS } from "@/lib/catalog-owner";
import { Card } from "@/components/ui";
import type { AgencyInfo } from "./types";

export function CalcAgencyCard({
  agency,
  managerName,
}: {
  agency: AgencyInfo;
  managerName: string;
}) {
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium">
            Агентские менеджера · {managerName}
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {(agency.percent ?? agency.rate * 100).toLocaleString("ru-RU")}
            %. С фирм менеджера — от (выручка − расходы − ЗП −
            монтажные), с остальных — от выручки. С фирм менеджера (
            {agency.managerOwners.length
              ? agency.managerOwners
                  .map(
                    (o) =>
                      CATALOG_OWNERS.find((c) => c.value === o)?.short ?? o,
                  )
                  .join(", ")
              : "не указаны"}
            ) списываются в калькуляции; с остальных — только в ЗП
            менеджера.
          </p>
        </div>
        <p className="text-2xl font-medium tabular-nums text-[var(--accent-deep)]">
          {formatMoney(agency.total)}
        </p>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {agency.byCompany.map((a) => (
          <div
            key={a.company}
            className="rounded-lg border border-[var(--line)] bg-[var(--panel-muted)] p-3"
          >
            <p className="ui-label">
              Аг. {a.short} · {a.label}
            </p>
            <p className="mt-1 text-xl font-medium tabular-nums">
              {formatMoney(a.agency)}
            </p>
            <p className="mt-1 text-caption text-[var(--muted)]">
              {a.agency <= 0
                ? "нет базы"
                : a.deductedFromFirm
                  ? "списано с фирмы в калькуляции"
                  : "в ЗП менеджера, без расхода фирмы"}
            </p>
          </div>
        ))}
      </div>
    </Card>
  );
}
