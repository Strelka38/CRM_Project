import assert from "node:assert/strict";
import { formatMoney } from "./format";
import { stripMontageRequestSentence } from "./staff-note";

const generated = ` За монтаж просит ${formatMoney(4000)}.`;

assert.equal(
  stripMontageRequestSentence(`очень заебался брат${generated}`),
  "очень заебался брат",
);
assert.equal(
  stripMontageRequestSentence("очень заебался брат За монтаж просит 4 000 ₽."),
  "очень заебался брат",
);
assert.equal(
  stripMontageRequestSentence("очень заебался брат. За монтаж просит 4 000 ₽."),
  "очень заебался брат.",
);
assert.equal(stripMontageRequestSentence(generated.trim()), "");
assert.equal(stripMontageRequestSentence("очень заебался брат"), "очень заебался брат");
assert.equal(
  stripMontageRequestSentence("За монтаж просит завтра"),
  "За монтаж просит завтра",
);
assert.equal(stripMontageRequestSentence(""), "");

console.log("staff-note tests ok");
