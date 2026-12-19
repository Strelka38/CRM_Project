import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { calculationLink } from "./QuoteHeaderActions";

const dir = dirname(fileURLToPath(import.meta.url));
const header = readFileSync(join(dir, "QuoteHeaderActions.tsx"), "utf8");
const editor = readFileSync(join(dir, "../QuoteEditor.tsx"), "utf8");

assert.deepEqual(calculationLink("q1", "CONFIRMED"), {
  href: "/calculations/q1",
  title: "Открыть калькуляцию",
});
assert.deepEqual(calculationLink("q1", "COMPLETED"), {
  href: "/calculations/q1",
  title: "Открыть калькуляцию",
});
assert.deepEqual(calculationLink("q1", "CALCULATED"), {
  href: null,
  title: "Доступно после подтверждения сметы",
});
assert.deepEqual(calculationLink("q1", "CANCELLED"), {
  href: null,
  title: "Калькуляция недоступна для отменённой сметы",
});
assert.equal(calculationLink("", "CONFIRMED").href, null);
assert.equal(calculationLink("", "COMPLETED").title, "Калькуляция ещё не создана");

assert.equal(header.includes("router.push"), false);
assert.match(header, /onOpenCalculation/);
assert.match(editor, /flushQuoteBeforeLeave/);
assert.match(editor, /quoteLeaveSaveDecision/);
assert.match(editor, /saveQueueRef\.current\.idle/);
assert.match(editor, /autosaveTimerRef/);
assert.match(editor, /savedSignatureRef\.current === snapshot\.signature/);
assert.match(editor, /router\.push\(href\)/);

console.log("QuoteHeaderActions.test.ts ok");
