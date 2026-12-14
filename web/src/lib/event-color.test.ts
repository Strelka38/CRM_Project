import assert from "node:assert/strict";
import {
  defaultEventColorId,
  isEventColorId,
  resolveEventColor,
  resolveQuoteEventColor,
} from "./event-color";

assert.equal(isEventColorId("green"), true);
assert.equal(isEventColorId(""), false);
assert.equal(isEventColorId("magenta"), false);

assert.equal(defaultEventColorId(["SHOW_MASTER"]), "yellow");
assert.equal(defaultEventColorId(["DIAKOM", "NE_EVENT"]), "blue");
assert.equal(defaultEventColorId([]), null);

assert.equal(resolveEventColor("teal", ["SHOW_MASTER"]).id, "teal");
assert.equal(resolveEventColor("", ["NE_EVENT"]).id, "violet");
assert.equal(resolveEventColor(null, []).id, null);

// Quote override beats manager; empty quote falls back to manager, then firm.
assert.equal(
  resolveQuoteEventColor("rose", "blue", ["SHOW_MASTER"]).id,
  "rose",
);
assert.equal(
  resolveQuoteEventColor("", "green", ["SHOW_MASTER"]).id,
  "green",
);
assert.equal(
  resolveQuoteEventColor(null, "", ["DIAKOM"]).id,
  "blue",
);
assert.equal(
  resolveQuoteEventColor("nope", "teal", ["NE_EVENT"]).id,
  "teal",
);
assert.equal(resolveQuoteEventColor("", "", []).fill, "");

console.log("event-color.test.ts ok");
