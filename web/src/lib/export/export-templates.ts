import { STANDARD_PRINT_OPTIONS, type QuotePrintOptions } from "./print-options";

/** Общий стартовый набор. Личные шаблоны менеджера живут в отдельном ключе. */
export const EXPORT_TEMPLATES_KEY = "exportTemplates";
export const PERSONAL_EXPORT_TEMPLATES_PREFIX = "exportTemplates.user.";
export const LAST_EXPORT_TEMPLATE_KEY = "export.lastTemplateId";
export const STANDARD_TEMPLATE_ID = "standard";

/** Значение пункта «Создать новый» в списке шаблонов. */
export const NEW_TEMPLATE_VALUE = "__new__";

export type ExportTemplateSettings = {
  includeSummary: boolean;
  allTabsOneSheet: boolean;
  showEquipmentPrice: boolean;
  showConsumablePrice: boolean;
  showServicePrice: boolean;
  /** Строка «Общая сумма» в шапке КП. Нет флага — показывать. */
  showKpGrandTotal: boolean;
  print: QuotePrintOptions;
};

export type ExportTemplate = {
  id: string;
  name: string;
  comment: string;
  /** Примечание под итогом сметы. Пусто — стандартная формулировка. */
  note: string;
  settings: ExportTemplateSettings;
};

export type PersonalExportStore = {
  templates: ExportTemplate[];
  defaultTemplateId: string;
};

const PRINT_KEYS = Object.keys(STANDARD_PRINT_OPTIONS) as Array<
  keyof QuotePrintOptions
>;

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function personalExportTemplatesKey(userId: string): string {
  return `${PERSONAL_EXPORT_TEMPLATES_PREFIX}${userId.trim()}`;
}

export function lastExportTemplateStorageKey(userId: string): string {
  const id = userId.trim();
  return id ? `${LAST_EXPORT_TEMPLATE_KEY}.${id}` : LAST_EXPORT_TEMPLATE_KEY;
}

/** Настройки печати без зон. Недостающие флаги берутся из стандартного шаблона. */
export function parseExportTemplateSettings(raw: unknown): ExportTemplateSettings {
  const src =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const printSrc =
    src.print && typeof src.print === "object"
      ? (src.print as Record<string, unknown>)
      : {};
  const print: QuotePrintOptions = { ...STANDARD_PRINT_OPTIONS };
  for (const key of PRINT_KEYS) {
    if (typeof printSrc[key] === "boolean") print[key] = printSrc[key];
  }
  return {
    includeSummary: flag(src.includeSummary, false),
    allTabsOneSheet: flag(src.allTabsOneSheet, true),
    showEquipmentPrice: flag(src.showEquipmentPrice, true),
    showConsumablePrice: flag(src.showConsumablePrice, true),
    showServicePrice: flag(src.showServicePrice, true),
    showKpGrandTotal: flag(src.showKpGrandTotal, true),
    print,
  };
}

export function readLastExportTemplateId(userId = ""): string {
  if (typeof window === "undefined") return STANDARD_TEMPLATE_ID;
  try {
    const raw =
      localStorage.getItem(lastExportTemplateStorageKey(userId))?.trim() ?? "";
    return raw || STANDARD_TEMPLATE_ID;
  } catch {
    return STANDARD_TEMPLATE_ID;
  }
}

export function writeLastExportTemplateId(id: string, userId = "") {
  if (typeof window === "undefined") return;
  const next = id.trim();
  if (!next || next === NEW_TEMPLATE_VALUE) return;
  try {
    localStorage.setItem(lastExportTemplateStorageKey(userId), next);
  } catch {
    /* quota / private mode */
  }
}

export function hasLastExportTemplateId(userId = ""): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Boolean(
      window.localStorage.getItem(lastExportTemplateStorageKey(userId))?.trim(),
    );
  } catch {
    return false;
  }
}

export function resolveExportTemplateId(
  saved: string,
  templates: readonly { id: string }[],
): string {
  const id = saved.trim();
  if (!id || id === NEW_TEMPLATE_VALUE) return STANDARD_TEMPLATE_ID;
  if (id === STANDARD_TEMPLATE_ID) return STANDARD_TEMPLATE_ID;
  if (templates.some((item) => item.id === id)) return id;
  return STANDARD_TEMPLATE_ID;
}

export function resolveDefaultTemplateId(
  saved: string,
  templates: readonly { id: string }[],
): string {
  return resolveExportTemplateId(saved, templates);
}

/** Примечание шаблона с именем «Базовый». Пустая строка — стандартная формулировка. */
export function baseTemplateNote(
  templates: readonly { name: string; note: string }[],
): string {
  const found = templates.find((item) => item.name.trim().toLowerCase() === "базовый");
  return found?.note.trim() || "";
}

const PRINT_SIG_KEYS = [...PRINT_KEYS].sort();

/** Подпись настроек шаблона. Смена галочек в шаблоне меняет строку. */
export function templateSettingsSignature(
  templateId: string,
  settings: ExportTemplateSettings,
): string {
  const print = PRINT_SIG_KEYS.map((key) => (settings.print[key] ? "1" : "0")).join("");
  return [
    templateId.trim() || STANDARD_TEMPLATE_ID,
    settings.includeSummary ? "1" : "0",
    settings.allTabsOneSheet ? "1" : "0",
    settings.showEquipmentPrice ? "1" : "0",
    settings.showConsumablePrice ? "1" : "0",
    settings.showServicePrice ? "1" : "0",
    settings.showKpGrandTotal ? "1" : "0",
    print,
  ].join(":");
}

export function signatureForTemplate(
  templateId: string,
  templates: readonly { id: string; settings: ExportTemplateSettings }[],
): string {
  const id = templateId.trim() || STANDARD_TEMPLATE_ID;
  if (id === STANDARD_TEMPLATE_ID) {
    return templateSettingsSignature(id, parseExportTemplateSettings(null));
  }
  const found = templates.find((item) => item.id === id);
  if (!found) return "";
  return templateSettingsSignature(found.id, found.settings);
}

/** Примечание выбранного шаблона. Стандартный — текст «Базовый», без чужого дефолта. */
export function templateNoteForSelection(
  templates: readonly { id: string; name: string; note: string }[],
  templateId: string,
): string {
  const id = templateId.trim() || STANDARD_TEMPLATE_ID;
  if (id === STANDARD_TEMPLATE_ID) return baseTemplateNote(templates);
  return templates.find((item) => item.id === id)?.note.trim() || "";
}

/**
 * Примечание для публичной ссылки.
 * Есть выбранный id — только он. Нет id (старые ссылки) — прежний дефолт.
 * Удалённый выбранный шаблон не подменяется дефолтным.
 */
export function noteForPublishedTemplate(
  store: {
    templates: readonly { id: string; name: string; note: string }[];
    defaultTemplateId: string;
  },
  selectedTemplateId: string | null,
): string {
  if (selectedTemplateId) {
    const id = selectedTemplateId.trim();
    if (!id || id === STANDARD_TEMPLATE_ID) {
      return templateNoteForSelection(store.templates, STANDARD_TEMPLATE_ID);
    }
    const found = store.templates.find((item) => item.id === id);
    return found ? found.note.trim() : "";
  }
  const defaultId = store.defaultTemplateId;
  const fromDefault =
    defaultId && defaultId !== STANDARD_TEMPLATE_ID
      ? store.templates.find((item) => item.id === defaultId)?.note || ""
      : "";
  return fromDefault || baseTemplateNote(store.templates);
}

export function parseExportTemplates(raw: unknown): ExportTemplate[] {
  let data = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw) as unknown;
    } catch {
      return [];
    }
  }
  if (!Array.isArray(data)) return [];
  const out: ExportTemplate[] = [];
  for (const item of data) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id.trim() : "";
    const name = typeof rec.name === "string" ? rec.name.trim() : "";
    if (!id || !name) continue;
    const settings = parseExportTemplateSettings(
      rec.settings && typeof rec.settings === "object" ? rec.settings : rec,
    );
    const comment = typeof rec.comment === "string" ? rec.comment.trim().slice(0, 200) : "";
    const note = typeof rec.note === "string" ? rec.note.trim().slice(0, 4000) : "";
    out.push({ id, name: name.slice(0, 80), comment, note, settings });
  }
  return out;
}

export function parsePersonalExportStore(raw: unknown): PersonalExportStore | null {
  let data = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const rec = data as Record<string, unknown>;
  if (!("templates" in rec)) return null;
  const templates = parseExportTemplates(rec.templates);
  const defaultTemplateId = resolveDefaultTemplateId(
    typeof rec.defaultTemplateId === "string" ? rec.defaultTemplateId : "",
    templates,
  );
  return { templates, defaultTemplateId };
}

export function serializePersonalExportStore(store: PersonalExportStore): string {
  return JSON.stringify({
    templates: store.templates,
    defaultTemplateId: resolveDefaultTemplateId(
      store.defaultTemplateId,
      store.templates,
    ),
  });
}

/** Копия общего набора. Дальше менеджер правит только свою запись. */
export function seedPersonalExportStore(
  sharedRaw: unknown,
  sharedDefaultId: string,
): PersonalExportStore {
  const templates = parseExportTemplates(sharedRaw);
  return {
    templates,
    defaultTemplateId: resolveDefaultTemplateId(sharedDefaultId, templates),
  };
}

const RESERVED = new Set(["стандартный шаблон", "создать новый"]);

export function templateNameError(
  name: string,
  existing: readonly { name: string }[],
): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Укажите название";
  if (trimmed.length > 80) return "Слишком длинное название";
  const key = trimmed.toLocaleLowerCase("ru");
  if (RESERVED.has(key)) return "Это название занято";
  if (existing.some((item) => item.name.trim().toLocaleLowerCase("ru") === key)) {
    return "Такой шаблон уже есть";
  }
  return null;
}
