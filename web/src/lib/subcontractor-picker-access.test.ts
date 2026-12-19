import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const srcDir = dirname(fileURLToPath(import.meta.url));

function read(path: string): string {
  return readFileSync(join(srcDir, path), "utf8");
}

const route = read("../app/api/subcontractors/route.ts");
const session = read("./session.ts");
const editor = read("../components/CalculationEditor.tsx");
const lines = read("../components/calculation-editor/CalcSubcontractLines.tsx");
const page = read("../app/(app)/calculations/[id]/page.tsx");
const detail = read("../app/api/calculations/[id]/route.ts");
const grant = read("./finance-grant.ts");

assert.match(session, /resolveSubcontractorListAccess/);
assert.match(session, /requireSubcontractorDirectoryAccess/);
assert.match(session, /requireCalculationsAccess/);
assert.match(route, /resolveSubcontractorListAccess/);
assert.match(route, /SUBCONTRACTOR_PICKER_SELECT/);
assert.match(route, /toSubcontractorPickerRow/);
assert.match(route, /subcontractorListSearchWhere\(q, directory\)/);
assert.match(route, /requireSubcontractorDirectoryAccess/);
assert.equal(route.includes("requireSubcontractorPickerAccess"), false);

assert.match(page, /section\.subcontractors/);
assert.match(page, /canManageSubcontractorDirectory/);
assert.match(editor, /canManageSubcontractorDirectory/);
assert.match(editor, /canAddToDirectory=\{canManageSubcontractorDirectory\}/);
assert.match(editor, /fetch\("\/api\/subcontractors\?active=0"\)/);
assert.match(editor, /onChangeAllocations=/);
assert.match(editor, /if \(!canManageSubcontractorDirectory\) return null;/);
assert.match(lines, /canAddToDirectory/);
assert.doesNotMatch(lines, /Сохранить расходы/);
assert.match(lines, /aria-label="Субподрядчик"/);
assert.match(lines, /aria-label="Расход"/);
assert.match(lines, /onChangeAllocations/);
assert.match(lines, /Добавить субподрядчика/);
assert.match(lines, /Добавить в базу/);
assert.match(lines, /\{canAddToDirectory \? \(/);
const directoryGate = lines.indexOf("{canAddToDirectory ?");
assert.ok(directoryGate > 0);
assert.ok(lines.indexOf('aria-label="Субподрядчик"') < directoryGate);
assert.ok(lines.indexOf('aria-label="Расход"') < directoryGate);
assert.ok(lines.indexOf("Добавить субподрядчика") < directoryGate);
assert.ok(lines.indexOf("Добавить в базу") > directoryGate);

assert.match(grant, /isCalculationLifecycle\(quote\.lifecycle\)/);
assert.match(detail, /assertCalculationInScope/);

console.log("subcontractor-picker-access.test.ts ok");
