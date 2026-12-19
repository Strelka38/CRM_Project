import assert from "node:assert/strict";
import { isCalcTab, navTab } from "./tab";

assert.equal(isCalcTab("staff"), true);
assert.equal(isCalcTab("expenses"), true);
assert.equal(isCalcTab("docs"), false);
assert.equal(isCalcTab(undefined), false);

// Якорь сотрудников важнее ?tab= и памяти
assert.equal(navTab({ hash: "#event-staff", initialTab: "stats", stored: "estimate" }), "staff");
assert.equal(navTab({ hash: "", initialTab: "stats", stored: "staff" }), "stats");
assert.equal(navTab({ hash: "#other", stored: "staff" }), "staff");
assert.equal(navTab({ hash: "", stored: "bogus" }), null);
assert.equal(navTab({ hash: "", stored: undefined }), null);
