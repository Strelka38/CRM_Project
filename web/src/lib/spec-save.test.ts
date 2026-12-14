import assert from "node:assert/strict";
import test from "node:test";
import {
  planSpecSave,
  readSpecRevisionId,
  SPEC_REVISION_CONFLICT_ERROR,
  specRevisionMatches,
} from "./spec-save";

test("revision ids match only when both sides saw the same head", () => {
  assert.equal(specRevisionMatches(null, null), true);
  assert.equal(specRevisionMatches("rev-1", "rev-1"), true);
  assert.equal(specRevisionMatches("rev-2", "rev-1"), false);
  assert.equal(specRevisionMatches("rev-1", null), false);
  assert.equal(specRevisionMatches(null, "rev-1"), false);
  assert.equal(readSpecRevisionId("rev-1"), "rev-1");
  assert.equal(readSpecRevisionId(null), null);
  assert.equal(readSpecRevisionId(""), null);
});

test("a newer local edit keeps its lines and still takes the saved revision", () => {
  const saved = planSpecSave({
    status: 200,
    body: { specRevisionId: "rev-2", lines: [{ key: "server" }] },
    epochAtSend: 1,
    epochNow: 2,
    conflictMessage: SPEC_REVISION_CONFLICT_ERROR,
    fallbackError: "fail",
  });
  assert.deepEqual(saved, { kind: "keep-local", specRevisionId: "rev-2" });

  const applied = planSpecSave({
    status: 200,
    body: { specRevisionId: "rev-2" },
    epochAtSend: 4,
    epochNow: 4,
    conflictMessage: SPEC_REVISION_CONFLICT_ERROR,
    fallbackError: "fail",
  });
  assert.deepEqual(applied, { kind: "apply", specRevisionId: "rev-2" });
});

test("a conflict does not hand back a revision the editor could save over", () => {
  const conflict = planSpecSave({
    status: 409,
    body: {
      error: "занято",
      specRevisionId: "rev-9",
      lines: [{ key: "fresh" }],
    },
    epochAtSend: 1,
    epochNow: 1,
    conflictMessage: SPEC_REVISION_CONFLICT_ERROR,
    fallbackError: "fail",
  });
  assert.deepEqual(conflict, { kind: "conflict", message: "занято" });
  assert.equal("specRevisionId" in conflict, false);
});

test("a failed save keeps the previous revision", () => {
  const failed = planSpecSave({
    status: 500,
    body: {},
    epochAtSend: 1,
    epochNow: 1,
    conflictMessage: SPEC_REVISION_CONFLICT_ERROR,
    fallbackError: "fail",
  });
  assert.deepEqual(failed, { kind: "failed", message: "fail" });
  assert.equal("specRevisionId" in failed, false);
});
