import { formatMoney } from "@/lib/format";
import { Card } from "@/components/ui";
import type { AutoExpense } from "./types";

export function CalcFreelancers({ items }: { items: AutoExpense[] }) {
  return (
    <section className="mb-6 space-y-3">
      <div>
        <h2 className="text-lg font-medium">Фрилансеры (авто из назначений)</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Не правятся здесь: ставка и монтаж задаются в назначениях на смете.
          Если человек и работал, и монтировал — две строки в расходе.
        </p>
      </div>
      <Card>
        {items.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-[var(--muted)]">
            Фрилансеров на смете нет
          </p>
        ) : (
          <ul className="divide-y divide-[var(--line)] text-sm">
            {items.map((e, i) => (
              <li
                key={`${e.name}-${i}`}
                className="flex items-center justify-between px-4 py-3"
              >
                <span>{e.name}</span>
                <span className="tabular-nums">{formatMoney(e.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
