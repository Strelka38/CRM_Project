import assert from "node:assert/strict";
import {
  formatOwnersCsv,
  ownerShortsWithFallback,
  parseOwnerCsv,
  parseOwnersCsv,
  parseOwnerToken,
  roundOwnerTotals,
} from "./catalog-owner";

assert.equal(parseOwnerToken("ШМ"), "SHOW_MASTER");
assert.equal(parseOwnerToken("шоу-мастер"), "SHOW_MASTER");
assert.equal(parseOwnerToken("Шоу Мастер"), "SHOW_MASTER");
assert.equal(parseOwnerToken("неivent"), null);
assert.equal(parseOwnerToken("НеИвент"), "NE_EVENT");
assert.equal(parseOwnerToken("ДК"), "DIAKOM");
assert.equal(parseOwnerCsv("диаком"), "DIAKOM");

assert.deepEqual(parseOwnersCsv("ШМ;NE"), ["SHOW_MASTER", "NE_EVENT"]);
assert.deepEqual(parseOwnersCsv("ДК+|SHOW_MASTER"), ["DIAKOM", "SHOW_MASTER"]);
assert.equal(formatOwnersCsv(["SHOW_MASTER", "DIAKOM"]), "ШМ;ДК");
assert.equal(ownerShortsWithFallback("", ["SHOW_MASTER"]), "ШМ");
assert.equal(ownerShortsWithFallback("—", ["DIAKOM"]), "ДК");
assert.equal(ownerShortsWithFallback("NE", ["SHOW_MASTER"]), "NE");

const rounded = roundOwnerTotals(
  { SHOW_MASTER: 5000.4, DIAKOM: 5000.4, NE_EVENT: 0 },
  0,
  10000.8,
);
assert.equal(rounded.total, 10001);
assert.equal(
  rounded.byCompany.SHOW_MASTER +
    rounded.byCompany.DIAKOM +
    rounded.byCompany.NE_EVENT +
    rounded.untagged,
  10001,
);

console.log("catalog-owner.test.ts ok");
