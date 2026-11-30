import { formatMoney } from "@/lib/format";
import { Card, TableColumns } from "@/components/ui";
import { OwnerChips } from "./OwnerChips";
import type { CostPosition } from "./totals";

export function CalcCostPositions({ rows }: { rows: CostPosition[] }) {
  return (
    <section className="mb-6 space-y-3">
      <div>
        <h2 className="text-lg font-medium">Расходы</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Позиции сметы с указанным закупом. Разница — сумма клиенту минус
          закуп.
        </p>
      </div>
      <Card>
        {rows.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-[var(--muted)]">
            Позиций с закупом нет
          </p>
        ) : (
          <TableColumns tableId="calc.costs" className="data-table-shell">
            <table className="data-table w-full min-w-[640px] text-left text-sm">
              <thead className="bg-[var(--table-head)] text-caption text-[var(--muted)] font-medium">
                <tr>
                  <th data-col="name" data-label="Позиция" className="px-4 py-3">Позиция</th>
                  <th data-col="firm" data-label="Фирма" className="px-4 py-3">Фирма</th>
                  <th data-col="cost" data-label="Закуп" className="px-4 py-3 text-right">Закуп</th>
                  <th data-col="diff" data-label="Разница" className="px-4 py-3 text-right">Разница</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-t border-[var(--line)]">
                    <td data-col="name" className="px-4 py-3">{row.name}</td>
                    <td data-col="firm" className="px-4 py-3">
                      {row.owners.length === 0 ? (
                        <span className="text-[var(--muted)]">—</span>
                      ) : (
                        <span className="inline-flex flex-wrap gap-0.5">
                          <OwnerChips owners={row.owners} />
                        </span>
                      )}
                    </td>
                    <td data-col="cost" className="px-4 py-3 text-right tabular-nums">
                      {formatMoney(row.cost)}
                    </td>
                    <td
                      data-col="diff"
                      className={`px-4 py-3 text-right tabular-nums ${
                        row.diff > 0
                          ? "text-success"
                          : row.diff < 0
                            ? "text-[var(--danger)]"
                            : ""
                      }`}
                    >
                      {row.diff > 0
                        ? `+${formatMoney(row.diff)}`
                        : formatMoney(row.diff)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableColumns>
        )}
      </Card>
    </section>
  );
}
