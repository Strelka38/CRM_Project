import assert from "node:assert/strict";
import { roundClientPayable, roundClientRuble } from "./export/estimate-layout";
import { fitImportedZones, MAX_QUOTE_ZONES } from "./quote-structure";

assert.equal(roundClientRuble(1001.4), 1001);
assert.equal(roundClientRuble(1001.5), 1002);
assert.equal(roundClientPayable(1001), 1005);
assert.equal(roundClientPayable(1005), 1005);
assert.equal(roundClientPayable(0), 0);

const zones = Array.from({ length: 14 }, (_, index) => ({
  name: `Лист ${index + 1}`,
  sortOrder: index,
}));
const blocks = zones.map((zone, index) => ({
  type: "ITEM" as const,
  sortOrder: index,
  name: zone.name,
  zoneIndex: index,
}));
const fitted = fitImportedZones({ zones, blocks }, MAX_QUOTE_ZONES);
assert.equal(fitted.structure.zones.length, MAX_QUOTE_ZONES);
assert.equal(fitted.structure.zones.at(-1)?.name, "Остальное");
assert.deepEqual(fitted.folded, ["Лист 12", "Лист 13", "Лист 14"]);
assert.ok(fitted.structure.blocks.some((block) => block.type === "SECTION" && block.title === "Лист 12"));

const same = fitImportedZones({ zones: zones.slice(0, 3), blocks: [] }, MAX_QUOTE_ZONES);
assert.equal(same.folded.length, 0);
assert.equal(same.structure.zones.length, 3);
