import assert from "node:assert/strict";
import { rangeSelectIds } from "./range-selection";

const ids = ["a", "b", "c", "d", "e"];

{
  const first = rangeSelectIds(ids, new Set(), "b", false, null);
  assert.deepEqual([...first.next], ["b"]);
  assert.equal(first.anchorIndex, 1);

  const block = rangeSelectIds(ids, first.next, "d", true, first.anchorIndex);
  assert.deepEqual([...block.next], ["b", "c", "d"]);
  assert.equal(block.anchorIndex, 1);

  const extended = rangeSelectIds(ids, block.next, "e", true, block.anchorIndex);
  assert.deepEqual([...extended.next], ["b", "c", "d", "e"]);
}

{
  const selected = new Set(["a", "e"]);
  const next = rangeSelectIds(ids, selected, "c", true, 0);
  assert.deepEqual([...next.next], ["a", "e", "b", "c"]);
}

{
  const off = rangeSelectIds(ids, new Set(["c"]), "c", false, 2);
  assert.deepEqual([...off.next], []);
  assert.equal(off.anchorIndex, 2);
}

{
  const missing = rangeSelectIds(ids, new Set(["a"]), "z", true, 0);
  assert.deepEqual([...missing.next], ["a"]);
  assert.equal(missing.anchorIndex, 0);
}

{
  const noAnchor = rangeSelectIds(ids, new Set(), "c", true, null);
  assert.deepEqual([...noAnchor.next], ["c"]);
  assert.equal(noAnchor.anchorIndex, 2);
}

console.log("range-selection.test.ts ok");
