import assert from "node:assert/strict";
import { safeCallbackUrl } from "./callback-url";

assert.equal(safeCallbackUrl(null), "/calendar");
assert.equal(safeCallbackUrl("//evil.example"), "/calendar");
assert.equal(safeCallbackUrl("/login"), "/calendar");
assert.equal(safeCallbackUrl("/quotes/q1"), "/quotes/q1");
assert.equal(
  safeCallbackUrl("/quotes/q1?tab=main"),
  "/quotes/q1?tab=main",
);
assert.equal(
  safeCallbackUrl("/calendar?entry=e1"),
  "/calendar?entry=e1",
);
