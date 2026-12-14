import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const srcDir = dirname(fileURLToPath(import.meta.url));

function read(path: string): string {
  return readFileSync(join(srcDir, path), "utf8");
}

function between(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from !== -1 && to > from, `${start} … ${end}`);
  return source.slice(from, to);
}

const project = read("../app/api/quotes/[id]/project/route.ts");
const zone = read("../app/api/quotes/[id]/zones/[zoneId]/route.ts");
const copy = read("../app/api/quotes/[id]/zones/copy/route.ts");
const clone = read("./quote-clone.ts");
const excel = read("../app/api/quotes/[id]/import-excel/route.ts");
const bulk = read("../app/api/quotes/bulk/route.ts");
const attachment = read("../app/api/quotes/[id]/attachments/[attachmentId]/route.ts");
const clientQuote = read("../app/api/client/quotes/[id]/route.ts");
const csv = read("../app/api/quotes/csv/route.ts");
const backup = read("./quote-backup.ts");
const client = read("../app/api/clients/[id]/route.ts");
const venue = read("../app/api/venues/[id]/route.ts");
const request = read("../app/api/requests/[id]/route.ts");
const quotePatch = read("../app/api/quotes/[id]/route.ts");
const calc = read("../app/api/calculations/[id]/route.ts");
const spec = read("../app/api/quotes/[id]/spec/route.ts");
const history = read("../app/api/quotes/[id]/history/route.ts");
const restore = read("../app/api/quotes/[id]/history/restore/route.ts");
const slots = read("./quote-assignment-slots.ts");
const notifications = read("./notifications.ts");

const partials = [
  project,
  zone,
  copy,
  excel,
  bulk,
  attachment,
  clientQuote,
  csv,
  client,
  venue,
  request,
  clone,
  backup,
];
for (const source of partials) {
  assert.equal(source.includes("baseContentRevision"), false);
}

assert.match(project, /withContentRevisionBumpWhen\(Object\.keys\(patch\)\.length > 0, patch\)/);
assert.equal(between(project, "export async function GET", "export async function PATCH").includes("withContentRevisionBump"), false);

const zoneTx = zone.indexOf("prisma.$transaction");
const zoneLock = zone.indexOf("lockQuoteRow(tx, id)");
const zoneWrite = zone.indexOf("tx.quoteZone.update");
const zoneBump = zone.indexOf("withContentRevisionBump({})");
assert.ok(zoneTx !== -1 && zoneTx < zoneLock && zoneLock < zoneWrite && zoneWrite < zoneBump);

const copyTx = copy.indexOf("prisma.$transaction");
const copyLock = copy.indexOf("lockQuoteRow(tx, target.id)");
const copyZone = copy.indexOf("tx.quoteZone.create");
const copyBump = copy.indexOf("withContentRevisionBump({})");
assert.ok(copyTx !== -1 && copyTx < copyLock && copyLock < copyZone && copyZone < copyBump);
assert.equal(copy.includes("source.id"), false);

const createQuote = between(
  clone,
  "export async function createQuoteFromStructure",
  "export async function applyStructureToQuote",
);
assert.equal(createQuote.includes("contentRevision"), false);
const apply = clone.slice(clone.indexOf("export async function applyStructureToQuote"));
const applyLock = apply.indexOf("lockQuoteRow");
const applyBudget = apply.indexOf("budget < 1");
const applyDelete = apply.indexOf("quoteBlock.deleteMany");
const applyBump = apply.indexOf("withContentRevisionBump");
assert.ok(applyLock !== -1 && applyLock < applyBudget && applyBudget < applyDelete && applyDelete < applyBump);
assert.match(excel, /applyStructureToQuote\(/);
assert.equal(excel.includes("prisma.quote.update"), false);

const bulkDelete = between(bulk, 'action === "delete"', 'action === "paid"');
assert.equal(bulkDelete.includes("contentRevision"), false);
assert.equal(bulkDelete.includes("withContentRevisionBump"), false);
assert.match(bulk, /withContentRevisionBump\(\{\s*paid: true/);
assert.match(bulk, /withContentRevisionBump\(\{ paid: true, invoiceSent: true \}\)/);
assert.match(bulk, /withContentRevisionBump\(\{ invoiceSent: true \}\)/);

const attachTx = attachment.indexOf("prisma.$transaction");
const attachLock = attachment.indexOf("lockQuoteRow(tx, id)");
const attachOn = attachment.indexOf("withContentRevisionBump({ invoiceSent: true })");
const attachOff = attachment.indexOf("withContentRevisionBump({ invoiceSent: false })");
const paidGuard = attachment.indexOf("if (!quote?.paid)");
assert.ok(attachTx !== -1 && attachTx < attachLock && attachLock < attachOn);
assert.ok(paidGuard !== -1 && paidGuard < attachOff);
assert.match(attachment, /clearInvoiceDueNotifications\(id\)/);
assert.equal(notifications.includes("contentRevision"), false);

assert.match(clientQuote, /withContentRevisionBump\(\{ clientBrief: body\.clientBrief \}\)/);
assert.equal(clientQuote.includes("baseContentRevision"), false);

const csvGet = between(csv, "export async function GET", "export async function POST");
assert.equal(csvGet.includes("contentRevision"), false);
const csvUpdate = between(csv, "await prisma.quote.update", "await prisma.quote.create");
assert.match(csvUpdate, /withContentRevisionBump\(data\)/);
assert.equal(csv.slice(csv.indexOf("await prisma.quote.create")).includes("withContentRevisionBump"), false);
assert.match(csv, /notifyManagersOfNewEvent/);

const backupUpdate = between(backup, "if (existing)", "await tx.quote.create");
assert.match(backupUpdate, /lockQuoteRow\(tx, existing\.id\)/);
assert.match(backupUpdate, /withContentRevisionBump\(/);
assert.match(backup, /assignmentImportWatermark: asJson\(rec\.assignmentImportWatermark\)/);
assert.equal(backup.includes("calculationRevision"), false);
assert.equal((backup.match(/withContentRevisionBump\(/g) ?? []).length, 1);
const backupCreate = backup.slice(backup.indexOf("await tx.quote.create"));
assert.equal(backupCreate.slice(0, backupCreate.indexOf("counts.quotes")).includes("contentRevision"), false);

assert.match(client, /withContentRevisionBump\(\{ client: body\.companyName\.trim\(\) \}\)/);
assert.equal((client.match(/withContentRevisionBump\(/g) ?? []).length, 1);
assert.match(venue, /withContentRevisionBump\(\{ place: body\.name\.trim\(\) \}\)/);
assert.equal((venue.match(/withContentRevisionBump\(/g) ?? []).length, 1);

const requestProject = request.slice(request.indexOf('kind === "project"'));
assert.match(requestProject, /withContentRevisionBump\(\{/);
assert.equal(between(request, "if (body.seen)", 'kind === "project"').includes("contentRevision"), false);
assert.equal((request.match(/withContentRevisionBump\(/g) ?? []).length, 1);

assert.equal(quotePatch.includes("withContentRevisionBump"), false);
assert.match(quotePatch, /contentRevisionWhere\(baseContentRevision\)/);
assert.equal(calc.includes("contentRevision"), false);
assert.equal(spec.includes("withContentRevisionBump"), false);
assert.equal(history.includes("withContentRevisionBump"), false);
assert.equal(restore.includes("withContentRevisionBump"), false);
const watermark = slots.slice(slots.indexOf("if (!watermarksEqual"));
assert.match(watermark, /assignmentImportWatermark: plan\.watermarks/);
assert.equal(watermark.includes("contentRevision"), false);

console.log("quote-external-writers.test.ts ok");
