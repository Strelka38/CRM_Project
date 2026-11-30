import type { ZoneTab } from "@/components/QuoteZoneTabs";
import { quoteSheetShowsIdentity } from "@/lib/quote-sheet-chrome";

export const EDITOR_PANE_TABS = [
  ["main", "Основное"],
  ["quote", "Смета"],
  ["spec", "Спека"],
  ["team", "Команда"],
  ["docs", "Документы"],
  ["history", "История"],
] as const;

export type EditorPane = (typeof EDITOR_PANE_TABS)[number][0];

export function parseEditorPane(
  value: string | null | undefined,
  isManager: boolean,
  canViewQuote = false,
): EditorPane {
  if (value === "docs" && !isManager) return "spec";
  if (value === "quote" && !(isManager || canViewQuote)) return "spec";
  if (
    value === "main" ||
    value === "spec" ||
    value === "history" ||
    value === "team" ||
    value === "docs" ||
    value === "quote"
  ) {
    return value;
  }
  return isManager ? "quote" : "spec";
}

/** Вкладка из URL важнее запомненной; `null` — оставить текущую. */
export function restoredEditorPane(
  initialPane: string | null,
  stored: EditorPane | undefined,
  isManager: boolean,
  canViewQuote: boolean,
): EditorPane | null {
  if (initialPane) return parseEditorPane(initialPane, isManager, canViewQuote);
  if (!stored) return null;
  return parseEditorPane(stored, isManager, canViewQuote);
}

export function visibleEditorPaneTabs(options: {
  viewQuote: boolean;
  isManager: boolean;
  isMobile: boolean;
  showHistory: boolean;
}) {
  return EDITOR_PANE_TABS.filter(([id]) => {
    if (id === "quote") return options.viewQuote;
    if (id === "docs") return options.isManager && !options.isMobile;
    if (id === "history") return options.showHistory && !options.isMobile;
    return true;
  });
}

/** На телефоне нет «Документов» и «Истории» — куда уводить с них. */
export function mobilePaneFallback(
  pane: EditorPane,
  viewQuote: boolean,
): EditorPane | null {
  if (pane === "history") return viewQuote ? "quote" : "spec";
  if (pane === "docs") return "spec";
  return null;
}

/** Какую вкладку-лист открыть после первой загрузки сметы. */
export function initialSheetTab(options: {
  initialZone: string | null;
  zones: ZoneTab[];
  remembered: string | undefined;
}): string {
  const { initialZone, zones } = options;
  const named = quoteSheetShowsIdentity(zones.length);
  if (initialZone === "summary" && named) return "summary";
  if (
    initialZone &&
    initialZone !== "summary" &&
    zones.some((z) => z.id === initialZone)
  ) {
    return initialZone;
  }
  const remembered = !initialZone ? options.remembered : undefined;
  if (
    remembered &&
    (remembered === "summary"
      ? named
      : zones.some((zone) => zone.id === remembered))
  ) {
    return remembered;
  }
  return zones[0]?.id || "summary";
}

/** «Сводная» без имён листов не показывается — уводим на первый лист. */
export function sheetTabFallback(
  activeTab: string,
  zones: ZoneTab[],
): string | null {
  if (quoteSheetShowsIdentity(zones.length)) return null;
  if (activeTab !== "summary") return null;
  return zones[0]?.id || null;
}
