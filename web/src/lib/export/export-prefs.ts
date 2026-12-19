import {
  STANDARD_TEMPLATE_ID,
  parseExportTemplateSettings,
  resolveExportTemplateId,
  signatureForTemplate,
  templateSettingsSignature,
  type ExportTemplate,
  type ExportTemplateSettings,
} from "./export-templates";
import { STANDARD_PRINT_OPTIONS, type QuotePrintOptions } from "./print-options";

export const QUOTE_EXPORT_PREFS_PREFIX = "export.quote.";

export type QuoteExportPrefs = ExportTemplateSettings & {
  templateId: string;
  zoneOn: Record<string, boolean>;
  /** Подпись настроек шаблона на момент записи. Пусто — старые prefs без версии. */
  templateSig: string;
};

export function quoteExportPrefsKey(quoteId: string, userId = ""): string {
  const quote = quoteId.trim();
  const user = userId.trim();
  return user
    ? `${QUOTE_EXPORT_PREFS_PREFIX}${user}.${quote}`
    : `${QUOTE_EXPORT_PREFS_PREFIX}${quote}`;
}

function asZoneOn(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, boolean> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (id && typeof value === "boolean") out[id] = value;
  }
  return out;
}

export function parseQuoteExportPrefs(raw: unknown): QuoteExportPrefs | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const settings = parseExportTemplateSettings(row);
  const templateId =
    typeof row.templateId === "string" && row.templateId.trim()
      ? row.templateId.trim()
      : STANDARD_TEMPLATE_ID;
  const templateSig =
    typeof row.templateSig === "string" ? row.templateSig.trim() : "";
  return {
    templateId,
    ...settings,
    print: { ...settings.print },
    zoneOn: asZoneOn(row.zoneOn),
    templateSig,
  };
}

export function readQuoteExportPrefs(
  quoteId: string,
  userId = "",
): QuoteExportPrefs | null {
  if (typeof window === "undefined") return null;
  const id = quoteId.trim();
  if (!id) return null;
  try {
    const raw = window.localStorage.getItem(quoteExportPrefsKey(id, userId));
    if (!raw) return null;
    return parseQuoteExportPrefs(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function writeQuoteExportPrefs(
  quoteId: string,
  prefs: QuoteExportPrefs,
  userId = "",
) {
  if (typeof window === "undefined") return;
  const id = quoteId.trim();
  if (!id) return;
  try {
    window.localStorage.setItem(
      quoteExportPrefsKey(id, userId),
      JSON.stringify({
        templateId: prefs.templateId,
        includeSummary: prefs.includeSummary,
        allTabsOneSheet: prefs.allTabsOneSheet,
        showEquipmentPrice: prefs.showEquipmentPrice,
        showConsumablePrice: prefs.showConsumablePrice,
        showServicePrice: prefs.showServicePrice,
        showKpGrandTotal: prefs.showKpGrandTotal,
        print: prefs.print,
        zoneOn: prefs.zoneOn,
        templateSig: prefs.templateSig,
      }),
    );
  } catch {
    /* quota / private mode */
  }
}

export function defaultZoneOn(
  zones: ReadonlyArray<{ id: string; active?: boolean }>,
): Record<string, boolean> {
  return Object.fromEntries(zones.map((zone) => [zone.id, zone.active !== false]));
}

/** Сохранённый выбор листов этой сметы. Новые листы: активные включены. */
export function mergeZoneOn(
  zones: ReadonlyArray<{ id: string; active?: boolean }>,
  saved?: Record<string, boolean> | null,
): Record<string, boolean> {
  const next: Record<string, boolean> = {};
  for (const zone of zones) {
    if (saved && zone.id in saved) next[zone.id] = saved[zone.id] === true;
    else next[zone.id] = zone.active !== false;
  }
  return next;
}

export function standardQuoteExportPrefs(
  zones: ReadonlyArray<{ id: string; active?: boolean }>,
): QuoteExportPrefs {
  return {
    templateId: STANDARD_TEMPLATE_ID,
    includeSummary: false,
    allTabsOneSheet: true,
    showEquipmentPrice: true,
    showConsumablePrice: true,
    showServicePrice: true,
    showKpGrandTotal: true,
    print: { ...STANDARD_PRINT_OPTIONS },
    zoneOn: defaultZoneOn(zones),
    templateSig: templateSettingsSignature(
      STANDARD_TEMPLATE_ID,
      parseExportTemplateSettings(null),
    ),
  };
}

export function prefsFromTemplate(
  templateId: string,
  settings: ExportTemplateSettings,
  zoneOn: Record<string, boolean>,
  templateSig = "",
): QuoteExportPrefs {
  return {
    templateId,
    includeSummary: settings.includeSummary,
    allTabsOneSheet: settings.allTabsOneSheet,
    showEquipmentPrice: settings.showEquipmentPrice,
    showConsumablePrice: settings.showConsumablePrice,
    showServicePrice: settings.showServicePrice,
    showKpGrandTotal: settings.showKpGrandTotal,
    print: { ...settings.print } as QuotePrintOptions,
    zoneOn: { ...zoneOn },
    templateSig,
  };
}

function settingsOfTemplate(
  templateId: string,
  templates: readonly ExportTemplate[],
): ExportTemplateSettings {
  if (templateId === STANDARD_TEMPLATE_ID) return parseExportTemplateSettings(null);
  return (
    templates.find((item) => item.id === templateId)?.settings ??
    parseExportTemplateSettings(null)
  );
}

function prefsOfTemplate(
  templateId: string,
  templates: readonly ExportTemplate[],
  zoneOn: Record<string, boolean>,
): QuoteExportPrefs {
  const settings = settingsOfTemplate(templateId, templates);
  return prefsFromTemplate(
    templateId,
    settings,
    zoneOn,
    signatureForTemplate(templateId, templates) ||
      templateSettingsSignature(templateId, settings),
  );
}

/**
 * Свести сохранённые prefs с актуальными шаблонами.
 * Совпадает подпись — оставляем разовые галочки. Шаблон изменился —
 * берём его настройки и не трогаем выбор листов. Удалённый шаблон
 * и устаревший last/default не возвращаем.
 */
export function reconcileQuoteExportPrefs(input: {
  stored: QuoteExportPrefs | null;
  templates: readonly ExportTemplate[];
  defaultTemplateId: string;
  lastTemplateId?: string;
  hasLastTemplate?: boolean;
  zones: ReadonlyArray<{ id: string; active?: boolean }>;
}): QuoteExportPrefs {
  const templates = input.templates;
  const defaultId = resolveExportTemplateId(input.defaultTemplateId, templates);
  const zoneOn = input.stored
    ? mergeZoneOn(input.zones, input.stored.zoneOn)
    : defaultZoneOn(input.zones);

  if (input.stored) {
    const wanted = input.stored.templateId;
    const exists =
      wanted === STANDARD_TEMPLATE_ID ||
      templates.some((item) => item.id === wanted);
    if (!exists) return prefsOfTemplate(defaultId, templates, zoneOn);
    const currentSig = signatureForTemplate(wanted, templates);
    if (input.stored.templateSig && input.stored.templateSig === currentSig) {
      return {
        ...input.stored,
        templateId: wanted,
        print: { ...input.stored.print },
        zoneOn,
        templateSig: currentSig,
      };
    }
    return prefsOfTemplate(wanted, templates, zoneOn);
  }

  let preferred = defaultId;
  if (input.hasLastTemplate && input.lastTemplateId) {
    const last = input.lastTemplateId.trim();
    if (
      last === STANDARD_TEMPLATE_ID ||
      templates.some((item) => item.id === last)
    ) {
      preferred = last;
    }
  }
  return prefsOfTemplate(preferred, templates, zoneOn);
}
