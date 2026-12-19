import assert from "node:assert/strict";
import { STANDARD_PRINT_OPTIONS } from "./print-options";
import { STANDARD_TEMPLATE_ID } from "./export-templates";
import {
  defaultZoneOn,
  mergeZoneOn,
  parseQuoteExportPrefs,
  quoteExportPrefsKey,
  readQuoteExportPrefs,
  standardQuoteExportPrefs,
  writeQuoteExportPrefs,
} from "./export-prefs";

const memory = new Map<string, string>();
const localStorage = {
  getItem(key: string) {
    return memory.has(key) ? memory.get(key)! : null;
  },
  setItem(key: string, value: string) {
    memory.set(key, value);
  },
  removeItem(key: string) {
    memory.delete(key);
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

assert.equal(quoteExportPrefsKey(" q1 "), "export.quote.q1");

const zonesA = [
  { id: "a1", active: true },
  { id: "a2", active: false },
];
const zonesB = [{ id: "b1", active: true }];

assert.deepEqual(defaultZoneOn(zonesA), { a1: true, a2: false });
assert.deepEqual(mergeZoneOn(zonesA, { a1: false, leftover: true }), {
  a1: false,
  a2: false,
});
assert.deepEqual(mergeZoneOn(zonesB, { a1: false }), { b1: true });

const parsed = parseQuoteExportPrefs({
  templateId: "tpl",
  includeSummary: true,
  showClient: true,
  print: { showClient: true, showLinePrice: false },
  zoneOn: { a1: false, bad: "no" },
});
assert.equal(parsed?.templateId, "tpl");
assert.equal(parsed?.includeSummary, true);
assert.equal(parsed?.print.showClient, true);
assert.equal(parsed?.print.showLinePrice, false);
assert.equal(parsed?.print.showFormedAt, STANDARD_PRINT_OPTIONS.showFormedAt);
assert.deepEqual(parsed?.zoneOn, { a1: false });
assert.equal(parseQuoteExportPrefs(null), null);

writeQuoteExportPrefs("quote-a", {
  ...standardQuoteExportPrefs(zonesA),
  templateId: STANDARD_TEMPLATE_ID,
  includeSummary: true,
  print: { ...STANDARD_PRINT_OPTIONS, showClient: true },
  zoneOn: { a1: false, a2: false },
});
writeQuoteExportPrefs("quote-b", {
  ...standardQuoteExportPrefs(zonesB),
  showEquipmentPrice: false,
  zoneOn: { b1: true },
});

const restoredA = readQuoteExportPrefs("quote-a");
const restoredB = readQuoteExportPrefs("quote-b");
assert.equal(restoredA?.includeSummary, true);
assert.equal(restoredA?.print.showClient, true);
assert.deepEqual(restoredA?.zoneOn, { a1: false, a2: false });
assert.equal(restoredB?.showEquipmentPrice, false);
assert.deepEqual(restoredB?.zoneOn, { b1: true });
assert.equal(readQuoteExportPrefs("quote-c"), null);

writeQuoteExportPrefs("quote-a", {
  ...standardQuoteExportPrefs(zonesA),
  includeSummary: false,
  print: { ...STANDARD_PRINT_OPTIONS },
  zoneOn: defaultZoneOn(zonesA),
});
assert.equal(readQuoteExportPrefs("quote-a")?.includeSummary, false);
assert.equal(readQuoteExportPrefs("quote-a")?.print.showClient, false);
assert.equal(readQuoteExportPrefs("quote-b")?.showEquipmentPrice, false);

console.log("export-prefs.test.ts ok");
