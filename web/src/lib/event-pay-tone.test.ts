import assert from "node:assert/strict";
import { eventPayTone } from "./event-pay-tone";

const now = new Date(2026, 9, 30, 15);

assert.equal(eventPayTone(new Date(2026, 10, 2), false, now), "none");
assert.equal(eventPayTone(new Date(2026, 9, 30), false, now), "none");
assert.equal(eventPayTone(new Date(2026, 9, 29), false, now), "yellow");
assert.equal(eventPayTone(new Date(2026, 9, 16), false, now), "yellow");
assert.equal(eventPayTone(new Date(2026, 9, 15), false, now), "red");
assert.equal(eventPayTone(new Date(2026, 8, 1), true, now), "none");
assert.equal(eventPayTone(null, false, now), "none");

console.log("event pay tone tests ok");
