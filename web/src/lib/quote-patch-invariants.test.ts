import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const srcDir = dirname(fileURLToPath(import.meta.url));
const quotePatch = readFileSync(
  join(srcDir, "../app/api/quotes/[id]/route.ts"),
  "utf8",
);
const assignments = readFileSync(
  join(srcDir, "../app/api/quotes/[id]/assignments/route.ts"),
  "utf8",
);
const assignmentOne = readFileSync(
  join(srcDir, "../app/api/quotes/[id]/assignments/[assignmentId]/route.ts"),
  "utf8",
);

assert.match(quotePatch, /stockWarning/);
assert.match(quotePatch, /stockIssues/);
assert.equal(quotePatch.includes("buildSpecLines"), false);
assert.equal(quotePatch.includes("writeSpecRevision"), false);
assert.equal(quotePatch.includes("tx.quote.update("), false);
assert.match(quotePatch, /tx\.quote\.updateMany\(/);
assert.match(quotePatch, /contentRevision:\s*\{\s*increment:\s*1\s*\}/);
assert.match(
  quotePatch,
  /contentRevision: revisionConflict\.contentRevision/,
);
const tx = quotePatch.indexOf("prisma.$transaction");
const claim = quotePatch.indexOf("contentRevisionWhere(baseContentRevision)");
const replaceBlocks = quotePatch.indexOf("quoteBlock.deleteMany");
assert.ok(tx !== -1 && claim > tx && replaceBlocks > claim);
assert.equal((quotePatch.match(/status: 409/g) ?? []).length, 1);
const stock = quotePatch.lastIndexOf("validateQuoteStock");
assert.equal(quotePatch.slice(stock, stock + 700).includes("status: 409"), false);
assert.ok(
  quotePatch.indexOf("baseContentRevision, ...meta") <
    quotePatch.indexOf("forbiddenBrigadierQuotePatchKeys(Object.keys(meta))"),
);

assert.match(assignments, /status: 409/);
assert.match(assignmentOne, /status: 409/);

console.log("quote-patch-invariants.test.ts ok");
