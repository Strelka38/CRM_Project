import { formatMoney } from "@/lib/format";
import { CATALOG_OWNERS, normalizeOwners } from "@/lib/catalog-owner";
import { Card, TableColumns } from "@/components/ui";
import {
  groupStaffRows,
  staffGroupBaseRow,
  staffGroupBonus,
  staffGroupDutyPay,
  staffGroupRole,
  staffGroupTotal,
} from "./staff-groups";
import { fitCol } from "./table-classes";
import { laborPercent, type LocalStaffTotals } from "./totals";
import type { AssignmentRow } from "./types";

export function CalcStaffStatsTable({
  assignments,
  staffTotals,
}: {
  assignments: AssignmentRow[];
  staffTotals: LocalStaffTotals;
}) {
  const groups = groupStaffRows(assignments);
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-medium">Расходы по сотрудникам</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Подробная разбивка базы, премий и монтажных. Выгрузка — иконка
          CSV сверху.
        </p>
      </div>
      <Card>
        {assignments.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-[var(--muted)]">
            Нет назначений
          </p>
        ) : (
          <TableColumns tableId="calc.staffStats" className="data-table-shell">
            <table className="data-table w-full text-left text-sm">
              <thead className="bg-[var(--table-head)] text-caption text-[var(--muted)] font-medium">
                <tr>
                  <th data-col="person" data-label="Сотрудник" className="px-3 py-3">Сотрудник</th>
                  <th data-col="kind" data-label="Тип" className={fitCol}>Тип</th>
                  <th data-col="role" data-label="Должность" className={fitCol}>Должность</th>
                  <th data-col="firm" data-label="Фирма" className={fitCol}>Фирма</th>
                  <th data-col="base" data-label="База" className={`${fitCol} text-right`}>База</th>
                  <th data-col="bonus" data-label="Премия" className={`${fitCol} text-right`}>Премия</th>
                  <th data-col="mount" data-label="Монтажные" className={`${fitCol} text-right`}>Монтажные</th>
                  <th data-col="total" data-label="Итого" className={`${fitCol} text-right`}>Итого</th>
                  <th data-col="pct" data-label="% ЗП" className={`${fitCol} text-right`}>% ЗП</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => {
                  const a = staffGroupBaseRow(group);
                  if (!a) return null;
                  const duty = staffGroupDutyPay(group);
                  return (
                  <tr key={`stat-${group.id}`} className="border-t border-[var(--line)]">
                    <td data-col="person" className="px-4 py-3 font-medium">
                      {a.userName}
                      {a.isFreelancer ? (
                        <span className="ml-2 text-caption text-[var(--muted)]">
                          фриланс
                        </span>
                      ) : null}
                    </td>
                    <td data-col="kind" className={`${fitCol} text-xs text-[var(--muted)]`}>
                      {group.event ? "шоу" : "монтаж"}
                    </td>
                    <td data-col="role" className={fitCol}>{staffGroupRole(group)}</td>
                    <td data-col="firm" className={fitCol}>
                      {normalizeOwners(a.owners).length === 0 ? (
                        <span className="text-[var(--muted)]">—</span>
                      ) : (
                        CATALOG_OWNERS.filter((o) => a.owners.includes(o.value))
                          .map((o) => o.short)
                          .join(" · ")
                      )}
                    </td>
                    <td data-col="base" className={`${fitCol} text-right tabular-nums`}>
                      {formatMoney(a.basePay)}
                    </td>
                    <td data-col="bonus" className={`${fitCol} text-right tabular-nums`}>
                      {formatMoney(staffGroupBonus(group))}
                    </td>
                    <td data-col="mount" className={`${fitCol} text-right tabular-nums`}>
                      {formatMoney(duty)}
                    </td>
                    <td data-col="total" className={`${fitCol} text-right font-medium tabular-nums`}>
                      {formatMoney(staffGroupTotal(group))}
                    </td>
                    <td data-col="pct" className={`${fitCol} text-right tabular-nums text-[var(--muted)]`}>
                      {!group.event || a.isFreelancer
                        ? "—"
                        : `${laborPercent(a, staffTotals.labor)} %`}
                    </td>
                  </tr>
                  );
                })}
                <tr className="border-t-2 border-[var(--ink)]/20 bg-[var(--selected)]/30">
                  <td className="px-4 py-3 font-medium" colSpan={4}>
                    Итого
                  </td>
                  <td className={`${fitCol} text-right tabular-nums`}>
                    {formatMoney(
                      groups.reduce((s, group) => s + (staffGroupBaseRow(group)?.basePay ?? 0), 0),
                    )}
                  </td>
                  <td className={`${fitCol} text-right tabular-nums`}>
                    {formatMoney(groups.reduce((s, group) => s + staffGroupBonus(group), 0))}
                  </td>
                  <td className={`${fitCol} text-right tabular-nums`}>
                    {formatMoney(staffTotals.montage)}
                  </td>
                  <td className={`${fitCol} text-right font-medium tabular-nums`}>
                    {formatMoney(staffTotals.payable)}
                  </td>
                  <td className={fitCol} />
                </tr>
              </tbody>
            </table>
          </TableColumns>
        )}
      </Card>
    </section>
  );
}
