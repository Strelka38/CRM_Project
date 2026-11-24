/**
 * Выделение строк диапазоном, как в таблицах файлов: обычный клик переключает
 * одну строку и запоминает её, Shift+клик выделяет все строки между ней и
 * предыдущей. Уже выбранные строки вне диапазона остаются выбранными.
 */
export function rangeSelectIds(
  orderedIds: readonly string[],
  selected: ReadonlySet<string>,
  id: string,
  shiftKey: boolean,
  anchorIndex: number | null,
): { next: Set<string>; anchorIndex: number | null } {
  const index = orderedIds.indexOf(id);
  if (index < 0) return { next: new Set(selected), anchorIndex };

  const next = new Set(selected);
  if (shiftKey && anchorIndex != null) {
    const start = Math.min(anchorIndex, index);
    const end = Math.max(anchorIndex, index);
    for (let i = start; i <= end; i++) {
      const rowId = orderedIds[i];
      if (rowId) next.add(rowId);
    }
    return { next, anchorIndex };
  }

  if (next.has(id)) next.delete(id);
  else next.add(id);
  return { next, anchorIndex: index };
}
