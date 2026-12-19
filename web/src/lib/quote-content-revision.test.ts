import assert from "node:assert/strict";
import test from "node:test";
import type { ZoneTab } from "@/components/QuoteZoneTabs";
import {
  quoteDocumentSignature,
  quotePatchPayload,
} from "@/components/quote-editor/quote-data";
import type { EditableBlock, QuoteMeta } from "@/components/quote-editor/types";
import {
  autosaveDecision,
  contentRevisionWhere,
  createSerialQueue,
  interpretContentRevisionWrite,
  planSaveRevision,
  quoteLeaveSaveDecision,
  QUOTE_CONTENT_CONFLICT_ERROR,
  readContentRevision,
  withContentRevisionBump,
  withContentRevisionBumpWhen,
  zoneReplaceNeedsRevision,
} from "./quote-content-revision";

const meta: QuoteMeta = {
  id: "q1",
  proposalNumber: "90",
  eventName: "Форум",
  date: "01.06.2026",
  mountDate: "",
  mountDurationDays: 1,
  demountDate: "",
  demountDurationDays: 1,
  time: "10:00",
  place: "",
  venueId: null,
  client: "Клиент",
  clientId: null,
  contactId: null,
  requestContact: "",
  managerName: "Анна",
  ownerId: "user-1",
  calendarOwners: [],
  eventColor: "",
  cashless: true,
  cashlessPercent: 10,
  durationDays: 1,
  notes: [],
  estimateDisclaimer: "",
  lifecycle: "CALCULATED",
  invoiceRequired: false,
  invoiceSent: false,
  paid: false,
  paymentComment: "",
  discountPercent: 0,
  brief: "ТЗ",
  clientBrief: "",
  clientBriefHidden: false,
  createdAt: "",
};

const zones: ZoneTab[] = [
  { id: "z1", name: "Зона 1", sortOrder: 0, active: true, workingDayIndexes: [] },
];

const blocks: EditableBlock[] = [
  {
    key: "b1",
    id: "b1",
    type: "ITEM",
    sortOrder: 0,
    zoneId: "z1",
    name: "Стойка",
    qty: 1,
    unitPrice: 1000,
  },
];

test("readContentRevision accepts only a non-negative integer", () => {
  assert.equal(readContentRevision(0), 0);
  assert.equal(readContentRevision(4), 4);
  assert.equal(readContentRevision(1.5), null);
  assert.equal(readContentRevision(-1), null);
  assert.equal(readContentRevision("4"), null);
  assert.equal(readContentRevision(null), null);
});

test("zone replace requires a client revision, a partial meta patch does not", () => {
  assert.equal(
    zoneReplaceNeedsRevision({ hasZones: true, hasBlocks: false, base: undefined }),
    true,
  );
  assert.equal(
    zoneReplaceNeedsRevision({ hasZones: false, hasBlocks: true, base: undefined }),
    true,
  );
  assert.equal(
    zoneReplaceNeedsRevision({ hasZones: true, hasBlocks: true, base: 0 }),
    false,
  );
  assert.equal(
    zoneReplaceNeedsRevision({
      hasZones: false,
      hasBlocks: false,
      base: undefined,
    }),
    false,
  );
});

test("a partial writer bumps the revision and does not compare a base", () => {
  assert.deepEqual(withContentRevisionBump({ clientBrief: "ТЗ" }), {
    clientBrief: "ТЗ",
    contentRevision: { increment: 1 },
  });
  assert.deepEqual(withContentRevisionBump({}), {
    contentRevision: { increment: 1 },
  });
  const bumped = withContentRevisionBump({ place: "Зал" });
  assert.equal("baseContentRevision" in bumped, false);
  assert.equal(contentRevisionWhere(undefined), undefined);

  const unchanged = { invoiceSent: true };
  assert.equal(withContentRevisionBumpWhen(false, unchanged), unchanged);
  assert.equal("contentRevision" in withContentRevisionBumpWhen(false, unchanged), false);
  assert.deepEqual(withContentRevisionBumpWhen(true, { paid: true }), {
    paid: true,
    contentRevision: { increment: 1 },
  });
});

test("conditional update reports the database revision, including zero", () => {
  assert.deepEqual(contentRevisionWhere(3), { contentRevision: 3 });
  assert.equal(contentRevisionWhere(undefined), undefined);
  assert.deepEqual(interpretContentRevisionWrite({ updatedCount: 1, current: 4 }), {
    ok: true,
  });
  assert.deepEqual(
    interpretContentRevisionWrite({ updatedCount: 0, current: null }),
    { ok: false, status: 404, error: "Not found" },
  );
  assert.deepEqual(
    interpretContentRevisionWrite({ updatedCount: 0, current: 6 }),
    {
      ok: false,
      status: 409,
      error: QUOTE_CONTENT_CONFLICT_ERROR,
      contentRevision: 6,
    },
  );
  assert.equal(
    interpretContentRevisionWrite({ updatedCount: 0, current: 0 }).ok,
    false,
  );
  const zero = interpretContentRevisionWrite({ updatedCount: 0, current: 0 });
  assert.equal(zero.ok, false);
  if (!zero.ok && zero.status === 409) {
    assert.equal(zero.contentRevision, 0);
  } else {
    assert.fail("revision 0 is a conflict, not a missing row");
  }
});

test("a saved response adopts the server revision and a conflict does not", () => {
  assert.deepEqual(
    planSaveRevision({
      status: 200,
      body: { contentRevision: 8, zones: [{ id: "server" }] },
      base: 4,
      conflictMessage: QUOTE_CONTENT_CONFLICT_ERROR,
      fallbackError: "fail",
    }),
    { kind: "saved", contentRevision: 8 },
  );
  assert.deepEqual(
    planSaveRevision({
      status: 200,
      body: {},
      base: 4,
      conflictMessage: QUOTE_CONTENT_CONFLICT_ERROR,
      fallbackError: "fail",
    }),
    { kind: "saved", contentRevision: 5 },
  );
  const conflict = planSaveRevision({
    status: 409,
    body: {
      error: "занято",
      contentRevision: 9,
      zones: [{ id: "fresh" }],
      blocks: [],
    },
    base: 4,
    conflictMessage: QUOTE_CONTENT_CONFLICT_ERROR,
    fallbackError: "fail",
  });
  assert.deepEqual(conflict, { kind: "conflict", message: "занято" });
  assert.equal("contentRevision" in conflict, false);
});

test("the loaded document is not saved until it changes, and a conflict blocks the queue", () => {
  const base = {
    canAutosave: true,
    loading: false,
    hasDocument: true,
    holdingLoad: false,
    blockedEmptyZones: false,
    conflict: false,
    savedSignature: null as string | null,
    nextSignature: "doc",
  };
  assert.equal(autosaveDecision(base), "baseline");
  assert.equal(
    autosaveDecision({ ...base, savedSignature: "doc", nextSignature: "doc" }),
    "skip",
  );
  assert.equal(
    autosaveDecision({ ...base, savedSignature: "doc", nextSignature: "next" }),
    "save",
  );
  assert.equal(
    autosaveDecision({
      ...base,
      savedSignature: "doc",
      nextSignature: "next",
      conflict: true,
    }),
    "skip",
  );
  assert.equal(autosaveDecision({ ...base, holdingLoad: true }), "wait");
  assert.equal(autosaveDecision({ ...base, loading: true }), "wait");
});

test("queued saves run one at a time and the next sees the previous revision", async () => {
  const queue = createSerialQueue();
  let revision = 1;
  const seen: number[] = [];
  let releaseFirst: () => void = () => {};
  const first = queue.enqueue(async () => {
    seen.push(revision);
    await new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    revision = 2;
  });
  const second = queue.enqueue(async () => {
    seen.push(revision);
  });
  await Promise.resolve();
  assert.deepEqual(seen, [1]);
  releaseFirst();
  await first;
  await second;
  assert.deepEqual(seen, [1, 2]);

  await assert.rejects(
    queue.enqueue(async () => {
      throw new Error("boom");
    }),
  );
  assert.equal(await queue.enqueue(async () => 7), 7);

  let idleDone = false;
  const pending = queue.enqueue(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    idleDone = true;
  });
  await queue.idle();
  assert.equal(idleDone, true);
  await pending;
});

test("leaving the quote saves only dirty edits and skips an unchanged historical snapshot", () => {
  const base = {
    canAutosave: true,
    conflict: false,
    savedSignature: "doc" as string | null,
    nextSignature: "doc",
  };
  assert.equal(quoteLeaveSaveDecision(base), "skip");
  assert.equal(
    quoteLeaveSaveDecision({ ...base, nextSignature: "confirmed" }),
    "save",
  );
  assert.equal(
    quoteLeaveSaveDecision({ ...base, savedSignature: null }),
    "stay",
  );
  assert.equal(quoteLeaveSaveDecision({ ...base, conflict: true }), "stay");
  assert.equal(
    quoteLeaveSaveDecision({
      ...base,
      nextSignature: "confirmed",
      canAutosave: false,
    }),
    "stay",
  );
});

test("full and partial patch bodies carry baseContentRevision and the signature ignores it", () => {
  const fullA = quotePatchPayload(meta, zones, blocks, true, 1);
  const fullB = quotePatchPayload(meta, zones, blocks, true, 2);
  assert.equal(fullA.baseContentRevision, 1);
  assert.equal(fullB.baseContentRevision, 2);
  assert.equal("zones" in fullA && Array.isArray(fullA.zones), true);
  const partial = quotePatchPayload(meta, zones, blocks, false, 4);
  assert.equal(partial.baseContentRevision, 4);
  assert.equal(partial.brief, "ТЗ");
  assert.equal("zones" in partial, false);
  assert.equal("blocks" in partial, false);
  assert.equal(
    quoteDocumentSignature(meta, zones, blocks, true),
    quoteDocumentSignature(meta, zones, blocks, true),
  );
  assert.notEqual(
    quoteDocumentSignature(meta, zones, blocks, true),
    quoteDocumentSignature({ ...meta, eventName: "Другое" }, zones, blocks, true),
  );
  const { baseContentRevision: revA, ...docA } = fullA;
  const { baseContentRevision: revB, ...docB } = fullB;
  assert.notEqual(revA, revB);
  assert.deepEqual(docA, docB);
});
