"use client";

import type { ComponentProps } from "react";
import { QuoteEstimateCards } from "@/components/QuoteEstimateCards";
import type { StockInfo } from "@/components/StockMarks";
import { QuoteAddLineBar } from "./QuoteAddLineBar";
import { QuoteEstimateTable, type QuoteTableOps } from "./QuoteEstimateTable";
import { stockShortfall } from "./block-ops";
import type { CalcLine, CalcSection, EditableBlock, KitPart } from "./types";

/**
 * Лист сметы: карточки на телефоне, таблица на десктопе, кнопки добавления.
 * Ветку выбирает CSS, а не JS: после SSR первый кадр должен быть правильным,
 * иначе на телефоне мелькает таблица.
 */
export function QuoteZoneSheet({
  zoneActive,
  isManager,
  canEditQuote,
  blocks,
  calcByKey,
  sections,
  stockMap,
  neededByItem,
  cashless,
  selectedKeys,
  onToggleSelected,
  onSelectRange,
  kitsOpen,
  kitParts,
  ops,
  onMoveBlock,
  addLine,
}: {
  zoneActive: boolean;
  isManager: boolean;
  canEditQuote: boolean;
  blocks: EditableBlock[];
  calcByKey: Map<string, CalcLine>;
  sections: CalcSection[];
  stockMap: Record<string, StockInfo | null>;
  neededByItem: Map<string, number>;
  cashless: boolean;
  selectedKeys: Set<string>;
  onToggleSelected: (key: string, shiftKey: boolean) => void;
  onSelectRange: (fromId: string, toId: string) => void;
  kitsOpen: boolean;
  kitParts: Record<string, KitPart[]>;
  ops: QuoteTableOps;
  onMoveBlock: (key: string, dir: -1 | 1) => void;
  addLine: ComponentProps<typeof QuoteAddLineBar>;
}) {
  const sectionSubtotal = (title: string | null | undefined) =>
    sections.find((s) => s.title === title)?.subtotal ?? 0;

  return (
    <>
      {!zoneActive ? (
        <p className="text-sm text-[var(--muted)]">
          Зона выключена: не входит в сумму КП и складской резерв.
          {canEditQuote ? " Включить можно в меню вкладки." : ""}
        </p>
      ) : null}
      <fieldset
        disabled={!isManager}
        className="flex min-h-0 min-w-0 flex-1 flex-col border-0 p-0 disabled:opacity-90"
      >
        <QuoteEstimateCards
          className="md:hidden"
          blocks={blocks}
          canEdit={canEditQuote}
          lineFor={(key) => calcByKey.get(key)}
          shortfallFor={(block) => stockShortfall(block, stockMap, neededByItem)}
          sectionSubtotal={sectionSubtotal}
          onUpdate={(key, patch) => ops.onUpdate(key, patch)}
          onRemove={ops.onRemove}
          onMove={onMoveBlock}
          emptyMessage={
            canEditQuote
              ? "Пока пусто. Добавьте раздел или позицию кнопками ниже."
              : "В этой зоне пока нет позиций"
          }
        />

        <QuoteEstimateTable
          blocks={blocks}
          canEdit={canEditQuote}
          calcByKey={calcByKey}
          sectionSubtotal={sectionSubtotal}
          stockMap={stockMap}
          neededByItem={neededByItem}
          cashless={cashless}
          selectedKeys={selectedKeys}
          onToggleSelected={onToggleSelected}
          onSelectRange={onSelectRange}
          kitsOpen={kitsOpen}
          kitParts={kitParts}
          ops={ops}
        />
        {/* Подсказка про drag и расшифровка складских колонок — только там,
            где есть и drag, и эти колонки. */}
        <p className="hidden text-caption text-[var(--muted)] md:block">
          {canEditQuote
            ? "Тяните ⠿ за ручку: раздел переносится вместе с позициями. Позиции из каталога можно перетащить в таблицу. "
            : ""}
          R — нужно в этом КП · RT — свободно на дату · T — всего на складе
        </p>

        {isManager ? <QuoteAddLineBar {...addLine} /> : null}
      </fieldset>
    </>
  );
}
