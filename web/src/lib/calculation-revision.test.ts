import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createSerialQueue } from "./quote-content-revision";
import {
  CALCULATION_CONFLICT_ERROR,
  calculationPatchBody,
  calculationRevisionWhere,
  calculationSaveIsCurrent,
  interpretCalculationRevisionWrite,
  planCalculationSave,
  readCalculationRevision,
  revisionAfterSave,
} from "./calculation-revision";

const planInput = {
  conflictMessage: CALCULATION_CONFLICT_ERROR,
  fallbackError: "Не удалось сохранить",
};

test("readCalculationRevision accepts only a non-negative integer", () => {
  assert.equal(readCalculationRevision(0), 0);
  assert.equal(readCalculationRevision(4), 4);
  assert.equal(readCalculationRevision(1.5), null);
  assert.equal(readCalculationRevision(-1), null);
  assert.equal(readCalculationRevision("4"), null);
  assert.equal(readCalculationRevision(null), null);
});

test("conditional update reports the database revision, including zero", () => {
  assert.deepEqual(calculationRevisionWhere(3), { calculationRevision: 3 });
  assert.deepEqual(
    interpretCalculationRevisionWrite({ updatedCount: 1, current: 4 }),
    { ok: true },
  );
  assert.deepEqual(
    interpretCalculationRevisionWrite({ updatedCount: 0, current: null }),
    { ok: false, status: 404, error: "Not found" },
  );
  assert.deepEqual(
    interpretCalculationRevisionWrite({ updatedCount: 0, current: 6 }),
    {
      ok: false,
      status: 409,
      error: CALCULATION_CONFLICT_ERROR,
      calculationRevision: 6,
    },
  );
  const zero = interpretCalculationRevisionWrite({ updatedCount: 0, current: 0 });
  assert.equal(zero.ok, false);
  if (!zero.ok && zero.status === 409) {
    assert.equal(zero.calculationRevision, 0);
  } else {
    assert.fail("revision 0 is a conflict, not a missing row");
  }
});

test("a newer local edit keeps its screen and still takes the saved revision", () => {
  const kept = planCalculationSave({
    ...planInput,
    status: 200,
    body: {
      baseCalculationRevision: 8,
      shares: [{ company: "DIAKOM", percent: 100 }],
      expenses: [{ name: "server" }],
    },
    base: 7,
    epochAtSend: 1,
    epochNow: 2,
  });
  assert.deepEqual(kept, { kind: "keep-local", calculationRevision: 8 });
  assert.equal("shares" in kept, false);
  assert.equal("expenses" in kept, false);

  const applied = planCalculationSave({
    ...planInput,
    status: 200,
    body: { baseCalculationRevision: 8, lineOverrides: [{ blockId: "server" }] },
    base: 7,
    epochAtSend: 4,
    epochNow: 4,
  });
  assert.deepEqual(applied, { kind: "apply", calculationRevision: 8 });
});

test("a saved response without a revision still advances one step", () => {
  assert.deepEqual(
    planCalculationSave({
      ...planInput,
      status: 200,
      body: { calculationRevision: 9 },
      base: 4,
      epochAtSend: 1,
      epochNow: 1,
    }),
    { kind: "apply", calculationRevision: 5 },
  );
});

test("a conflict does not hand back a revision the editor could save over", () => {
  const conflict = planCalculationSave({
    ...planInput,
    status: 409,
    body: {
      error: "занято",
      baseCalculationRevision: 9,
      shares: [],
      expenses: [],
      lineOverrides: [],
      assignmentPay: [],
    },
    base: 4,
    epochAtSend: 1,
    epochNow: 3,
  });
  assert.deepEqual(conflict, { kind: "conflict", message: "занято" });
  assert.equal("calculationRevision" in conflict, false);
  assert.equal(revisionAfterSave(4, conflict), 4);
});

test("a failed save keeps the previous revision", () => {
  const failed = planCalculationSave({
    ...planInput,
    status: 400,
    body: { error: "Сумма долей должна быть больше 0" },
    base: 2,
    epochAtSend: 1,
    epochNow: 1,
  });
  assert.deepEqual(failed, {
    kind: "failed",
    message: "Сумма долей должна быть больше 0",
  });
  assert.equal(revisionAfterSave(2, failed), 2);
});

test("success advances the base, including when the response is not applied", () => {
  const kept = planCalculationSave({
    ...planInput,
    status: 200,
    body: { baseCalculationRevision: 3 },
    base: 2,
    epochAtSend: 1,
    epochNow: 2,
  });
  assert.equal(revisionAfterSave(2, kept), 3);
  const applied = planCalculationSave({
    ...planInput,
    status: 200,
    body: { baseCalculationRevision: 4 },
    base: 3,
    epochAtSend: 2,
    epochNow: 2,
  });
  assert.equal(revisionAfterSave(3, applied), 4);
});

test("a reload or a conflict drops an in-flight response", () => {
  const current = {
    appliedAtSend: 1,
    appliedNow: 1,
    requestedAtSend: 1,
    requestedNow: 1,
    conflict: false,
  };
  assert.equal(calculationSaveIsCurrent(current), true);
  assert.equal(calculationSaveIsCurrent({ ...current, requestedNow: 2 }), false);
  assert.equal(calculationSaveIsCurrent({ ...current, appliedNow: 2 }), false);
  assert.equal(calculationSaveIsCurrent({ ...current, conflict: true }), false);
});

test("every patch body carries the revision the screen was loaded from", () => {
  const partial = calculationPatchBody({ assignmentPay: [{ id: "a1" }] }, 0);
  assert.equal(partial.baseCalculationRevision, 0);
  assert.deepEqual(partial.assignmentPay, [{ id: "a1" }]);
  const full = calculationPatchBody(
    { sharesCustom: true, expenses: [], lineOverrides: [] },
    6,
  );
  assert.equal(full.baseCalculationRevision, 6);
  assert.equal(full.sharesCustom, true);
});

test("queued saves see the revision of the save that finished before them", async () => {
  const queue = createSerialQueue();
  let revision = 0;
  let releaseFirst: () => void = () => {};
  const seen: number[] = [];
  const first = queue.enqueue(async () => {
    const base = revision;
    seen.push(base);
    await new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const plan = planCalculationSave({
      ...planInput,
      status: 200,
      body: { baseCalculationRevision: base + 1 },
      base,
      epochAtSend: 1,
      epochNow: 2,
    });
    revision = revisionAfterSave(base, plan);
    assert.equal(plan.kind, "keep-local");
  });
  const second = queue.enqueue(async () => {
    seen.push(revision);
    const plan = planCalculationSave({
      ...planInput,
      status: 200,
      body: { baseCalculationRevision: revision + 1 },
      base: revision,
      epochAtSend: 2,
      epochNow: 2,
    });
    assert.equal(plan.kind, "apply");
    revision = revisionAfterSave(revision, plan);
  });
  await Promise.resolve();
  assert.deepEqual(seen, [0]);
  releaseFirst();
  await first;
  await second;
  assert.deepEqual(seen, [0, 1]);
  assert.equal(revision, 2);
});

test("calculation PATCH claims and increments its own revision before replacing overrides", () => {
  const route = readFileSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      "../app/api/calculations/[id]/route.ts",
    ),
    "utf8",
  );
  assert.equal(route.includes("contentRevision"), false);
  assert.equal(route.includes("specRevision"), false);
  assert.equal(route.includes("quoteAuditEvent"), false);
  assert.equal((route.match(/\$transaction/g) ?? []).length, 1);
  assert.equal((route.match(/status: 409/g) ?? []).length, 1);
  assert.match(
    route,
    /calculationRevision:\s*\{\s*increment:\s*1\s*\}/,
  );
  const tx = route.indexOf("prisma.$transaction");
  const claim = route.indexOf(
    "calculationRevisionWhere(body.baseCalculationRevision)",
  );
  const early = route.indexOf("return interpretCalculationRevisionWrite");
  const shares = route.indexOf("quoteCalcShare.deleteMany");
  const expenses = route.indexOf("quoteExtraExpense.deleteMany");
  const lines = route.indexOf("quoteCalcLineOverride.deleteMany");
  const pay = route.indexOf("quoteAssignment.updateMany");
  const conflict = route.indexOf("status: 409");
  const reload = route.lastIndexOf("loadQuote(id)");
  assert.ok(tx !== -1 && claim > tx && early > claim);
  assert.ok(shares > early && expenses > early && lines > early && pay > early);
  assert.ok(conflict > pay && conflict < reload);
  assert.match(route, /baseCalculationRevision: quote\.calculationRevision/);
  assert.match(route, /baseCalculationRevision: write\.calculationRevision/);
});
