import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const srcDir = dirname(fileURLToPath(import.meta.url));

function read(path: string): string {
  return readFileSync(join(srcDir, path), "utf8");
}

const grant = read("./finance-grant.ts");
const list = read("../app/api/calculations/route.ts");
const detail = read("../app/api/calculations/[id]/route.ts");
const csv = read("../app/api/calculations/[id]/csv/route.ts");
const view = read("../components/CalculationsView.tsx");
const header = read("../components/quote-editor/QuoteHeaderActions.tsx");
const project = read("../components/ProjectModal.tsx");
const session = read("./session.ts");

assert.match(grant, /isCalculationLifecycle\(quote\.lifecycle\)/);
assert.match(grant, /ownersInScope/);
assert.match(grant, /firmScope/);
assert.match(grant, /assertCalculationInScope/);

assert.match(detail, /requireCalculationsAccess/);
assert.match(detail, /assertCalculationInScope/);
assert.equal(
  [...detail.matchAll(/await assertCalculationInScope\(id, firmScope\)/g)].length,
  2,
);
assert.match(csv, /requireCalculationsAccess/);
assert.equal(
  [...csv.matchAll(/await assertCalculationInScope\(id, firmScope\)/g)].length,
  2,
);

assert.match(list, /calculationListLifecycleWhere\(lifecycle\)/);
assert.match(list, /requireCalculationsAccess/);
assert.match(list, /firmScope/);
assert.equal(list.includes("ROSTER_LIFECYCLES"), false);
assert.equal(list.includes("isRosterLifecycle"), false);

assert.match(view, /calculationListFilterValue/);
assert.equal(view.includes('value="CALCULATED"'), false);
assert.equal(view.includes("Все (кроме отменённых)"), false);
assert.match(view, /Подтверждено \+ завершено/);

assert.match(header, /isCalculationLifecycle/);
assert.match(header, /onOpenCalculation/);
assert.equal(header.includes("router.push"), false);
assert.match(project, /isCalculationLifecycle\(project\.lifecycle\)/);
assert.match(session, /requireCalculationsAccess/);
assert.match(session, /canAccessCalculations/);

console.log("calculation-access.test.ts ok");
