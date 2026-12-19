import assert from "node:assert/strict";
import { STANDARD_PRINT_OPTIONS } from "./print-options";
import {
  parseExportTemplateSettings,
  baseTemplateNote,
  noteForPublishedTemplate,
  parseExportTemplates,
  parsePersonalExportStore,
  personalExportTemplatesKey,
  resolveExportTemplateId,
  seedPersonalExportStore,
  serializePersonalExportStore,
  lastExportTemplateStorageKey,
  readLastExportTemplateId,
  writeLastExportTemplateId,
  STANDARD_TEMPLATE_ID,
  signatureForTemplate,
  templateNameError,
  templateNoteForSelection,
  templateSettingsSignature,
} from "./export-templates";

const parsed = parseExportTemplates(
  JSON.stringify([
    {
      id: "a",
      name: "  Для клиента  ",
      settings: {
        includeSummary: true,
        allTabsOneSheet: false,
        showEquipmentPrice: false,
        showConsumablePrice: true,
        showServicePrice: false,
        print: { showClient: true, showLinePrice: false },
        zoneIds: ["should-drop"],
      },
    },
    { id: "", name: "пусто" },
    { name: "без id" },
  ]),
);

assert.equal(parsed.length, 1);
assert.equal(parsed[0]?.name, "Для клиента");
assert.equal(parsed[0]?.note, "");
assert.equal(parsed[0]?.settings.includeSummary, true);
assert.equal(parsed[0]?.settings.allTabsOneSheet, false);
assert.equal(parsed[0]?.settings.showEquipmentPrice, false);
assert.equal(parsed[0]?.settings.showServicePrice, false);
assert.equal(parsed[0]?.settings.showKpGrandTotal, true);
assert.equal(parsed[0]?.settings.print.showClient, true);
assert.equal(parsed[0]?.settings.print.showLinePrice, false);
assert.equal(parsed[0]?.settings.print.showFormedAt, STANDARD_PRINT_OPTIONS.showFormedAt);
assert.equal(parsed[0]?.settings.print.showTaxSeparate, true);
assert.equal("zoneIds" in parsed[0]!.settings, false);

assert.equal(parseExportTemplates("not-json").length, 0);
assert.equal(parseExportTemplates({}).length, 0);

const defaults = parseExportTemplateSettings(null);
assert.equal(defaults.includeSummary, false);
assert.equal(defaults.allTabsOneSheet, true);
assert.equal(defaults.showKpGrandTotal, true);
assert.deepEqual(defaults.print, STANDARD_PRINT_OPTIONS);

const hiddenTotal = parseExportTemplateSettings({ showKpGrandTotal: false });
assert.equal(hiddenTotal.showKpGrandTotal, false);

assert.equal(templateNameError("  ", []), "Укажите название");
assert.equal(templateNameError("Стандартный шаблон", []), "Это название занято");
assert.equal(templateNameError("создать новый", []), "Это название занято");
assert.equal(
  templateNameError("Для клиента", [{ name: "для клиента" }]),
  "Такой шаблон уже есть",
);
assert.equal(templateNameError("Свой", [{ name: "Другой" }]), null);

assert.equal(resolveExportTemplateId("standard", [{ id: "a" }]), STANDARD_TEMPLATE_ID);
assert.equal(resolveExportTemplateId("a", [{ id: "a" }]), "a");
assert.equal(resolveExportTemplateId("gone", [{ id: "a" }]), STANDARD_TEMPLATE_ID);
assert.equal(resolveExportTemplateId("__new__", [{ id: "a" }]), STANDARD_TEMPLATE_ID);
assert.equal(resolveExportTemplateId("  ", []), STANDARD_TEMPLATE_ID);
assert.equal(
  baseTemplateNote([
    { name: "Базовый", note: "  Свой текст  " },
    { name: "Другой", note: "нет" },
  ]),
  "Свой текст",
);
assert.equal(baseTemplateNote([{ name: "Другой", note: "нет" }]), "");

assert.equal(
  personalExportTemplatesKey(" user-a "),
  "exportTemplates.user.user-a",
);
assert.notEqual(
  personalExportTemplatesKey("user-a"),
  personalExportTemplatesKey("user-b"),
);
assert.equal(
  lastExportTemplateStorageKey("mgr-1"),
  "export.lastTemplateId.mgr-1",
);
assert.notEqual(
  lastExportTemplateStorageKey("mgr-1"),
  lastExportTemplateStorageKey("mgr-2"),
);

const seeded = seedPersonalExportStore(
  JSON.stringify([
    {
      id: "base",
      name: "Базовый",
      note: "Стартовое",
      settings: { includeSummary: true, showKpGrandTotal: false },
    },
  ]),
  "base",
);
assert.equal(seeded.templates.length, 1);
assert.equal(seeded.templates[0]?.note, "Стартовое");
assert.equal(seeded.templates[0]?.settings.includeSummary, true);
assert.equal(seeded.templates[0]?.settings.showKpGrandTotal, false);
assert.equal(seeded.defaultTemplateId, "base");

const seededGone = seedPersonalExportStore("[]", "missing");
assert.equal(seededGone.defaultTemplateId, STANDARD_TEMPLATE_ID);

const stored = parsePersonalExportStore(serializePersonalExportStore(seeded));
assert.equal(stored?.templates[0]?.id, "base");
assert.equal(stored?.defaultTemplateId, "base");
assert.equal(parsePersonalExportStore(null), null);
assert.equal(parsePersonalExportStore("[]"), null);
assert.equal(parsePersonalExportStore({ templates: [] })?.templates.length, 0);
assert.equal(
  parsePersonalExportStore({ templates: [], defaultTemplateId: "gone" })
    ?.defaultTemplateId,
  STANDARD_TEMPLATE_ID,
);

const memory = new Map<string, string>();
const localStorage = {
  getItem(key: string) {
    return memory.has(key) ? memory.get(key)! : null;
  },
  setItem(key: string, value: string) {
    memory.set(key, value);
  },
};
Object.defineProperty(globalThis, "window", {
  value: { localStorage },
  configurable: true,
});
Object.defineProperty(globalThis, "localStorage", {
  value: localStorage,
  configurable: true,
});
writeLastExportTemplateId("tpl-a", "mgr-a");
writeLastExportTemplateId("tpl-b", "mgr-b");
assert.equal(readLastExportTemplateId("mgr-a"), "tpl-a");
assert.equal(readLastExportTemplateId("mgr-b"), "tpl-b");
assert.equal(readLastExportTemplateId("mgr-c"), STANDARD_TEMPLATE_ID);

const sigA = templateSettingsSignature("tpl", parseExportTemplateSettings(null));
const sigB = templateSettingsSignature(
  "tpl",
  parseExportTemplateSettings({ showKpGrandTotal: false }),
);
assert.notEqual(sigA, sigB);
assert.equal(
  signatureForTemplate("standard", []),
  templateSettingsSignature("standard", parseExportTemplateSettings(null)),
);
assert.equal(signatureForTemplate("missing", []), "");

const noteStore = {
  templates: [
    { id: "base", name: "Базовый", note: "Базовое" },
    { id: "pick", name: "Выбранный", note: "Выбранное" },
    { id: "def", name: "Дефолт", note: "Дефолтное" },
  ],
  defaultTemplateId: "def",
};
assert.equal(templateNoteForSelection(noteStore.templates, "pick"), "Выбранное");
assert.equal(templateNoteForSelection(noteStore.templates, "standard"), "Базовое");
assert.equal(noteForPublishedTemplate(noteStore, "pick"), "Выбранное");
assert.equal(noteForPublishedTemplate(noteStore, "standard"), "Базовое");
assert.equal(noteForPublishedTemplate(noteStore, "gone"), "");
assert.equal(noteForPublishedTemplate(noteStore, null), "Дефолтное");

console.log("export-templates.test.ts ok");
