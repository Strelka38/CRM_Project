import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const srcDir = dirname(fileURLToPath(import.meta.url));
const specRoute = readFileSync(
  join(srcDir, "../app/api/quotes/[id]/spec/route.ts"),
  "utf8",
);
const historyRoute = readFileSync(
  join(srcDir, "../app/api/quotes/[id]/history/route.ts"),
  "utf8",
);
const restoreRoute = readFileSync(
  join(srcDir, "../app/api/quotes/[id]/history/restore/route.ts"),
  "utf8",
);

assert.equal(specRoute.includes("data: { specLineOrder: lineOrder }"), false);
assert.match(specRoute, /baseSpecRevisionId/);
assert.match(specRoute, /specRevisionId: payload\.specRevisionId/);
assert.match(specRoute, /specRevisionMatches/);
assert.match(specRoute, /lockQuoteRow/);
assert.equal((specRoute.match(/status: 409/g) ?? []).length, 1);
const specTx = specRoute.indexOf("const result = await prisma.$transaction");
const specCheck = specRoute.indexOf("specRevisionMatches(currentId");
const specWipe = specRoute.indexOf("tx.specOverride.deleteMany");
const specWrite = specRoute.indexOf("await writeSpecRevision(");
assert.ok(specTx !== -1 && specTx < specCheck && specCheck < specWipe && specWipe < specWrite);

assert.equal(historyRoute.includes("buildQuoteSnapshotPayload(quote)"), false);
assert.match(historyRoute, /buildQuoteSnapshotPayload\(fresh\)/);
assert.match(historyRoute, /copiedSpecRevisionId/);
const payloadAt = historyRoute.indexOf("buildQuoteSnapshotPayload(fresh)");
const lockBefore = historyRoute.lastIndexOf("lockQuoteRow", payloadAt);
const txBefore = historyRoute.lastIndexOf("prisma.$transaction", payloadAt);
assert.ok(txBefore !== -1 && lockBefore > txBefore && payloadAt > lockBefore);
const specRead = historyRoute.indexOf("latestSpecRevision(id, tx)");
const specLockCall = historyRoute.lastIndexOf("lockQuoteRow(tx, id)", specRead);
const specHeadTx = historyRoute.indexOf("prisma.$transaction");
assert.ok(specHeadTx !== -1 && specHeadTx < specLockCall && specLockCall < specRead);

assert.match(restoreRoute, /baseContentRevision/);
assert.match(restoreRoute, /contentRevision:\s*\{\s*increment:\s*1\s*\}/);
assert.match(restoreRoute, /workingDayIndexes/);
assert.match(restoreRoute, /id: blockId/);
assert.match(restoreRoute, /status: 409/);
assert.equal(restoreRoute.includes("quoteCalcLineOverride"), false);
const claim = restoreRoute.indexOf("contentRevisionWhere(baseContentRevision)");
const deleteBlocks = restoreRoute.indexOf("quoteBlock.deleteMany");
assert.ok(claim !== -1 && claim < deleteBlocks);

console.log("spec-history-concurrency.test.ts ok");
