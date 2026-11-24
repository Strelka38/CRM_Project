import assert from "node:assert/strict";
import {
  isTextEntry,
  keyboardVisualHeight,
  mobileChromeActive,
  scrollDeltaToReveal,
  visualHeightSettled,
} from "./mobile-viewport";

assert.equal(typeof mobileChromeActive, "function");
assert.equal(mobileChromeActive(), false);
assert.equal(isTextEntry(null), false);

assert.equal(keyboardVisualHeight(800, 780), null);
assert.equal(keyboardVisualHeight(800, 500), 500);
assert.equal(keyboardVisualHeight(800, 721), null);
assert.equal(keyboardVisualHeight(800, 720), 720);

assert.equal(visualHeightSettled(null, null), false);
assert.equal(visualHeightSettled(null, 500), true);
assert.equal(visualHeightSettled(500, 500), false);
assert.equal(visualHeightSettled(500, 508), false);
assert.equal(visualHeightSettled(500, 470), true);
assert.equal(visualHeightSettled(500, null), true);

assert.equal(scrollDeltaToReveal(100, 140, 0, 500), 0);
assert.equal(scrollDeltaToReveal(400, 560, 0, 500), 60);
assert.equal(scrollDeltaToReveal(-20, 40, 16, 500), -36);
