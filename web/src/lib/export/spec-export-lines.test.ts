import assert from "node:assert/strict";
import { specLinesForExport, type SpecExportLine } from "./spec";

const lines: SpecExportLine[] = [
  {
    type: "ITEM",
    title: null,
    name: "Активная позиция",
    qty: 1,
    kitName: null,
    zoneActive: true,
  },
  {
    type: "ITEM",
    title: null,
    name: "Выключенная позиция",
    qty: 3,
    kitName: null,
    zoneActive: false,
  },
  {
    type: "ITEM",
    title: null,
    name: "Скрытая позиция",
    qty: 1,
    kitName: null,
    hidden: true,
    zoneActive: true,
  },
  {
    type: "SECTION",
    title: "Старый раздел",
    name: null,
    qty: 0,
    kitName: null,
  },
];

const exported = specLinesForExport(lines);
assert.deepEqual(
  exported.map((line) => line.name || line.title),
  ["Активная позиция", "Старый раздел"],
);

console.log("spec-export-lines.test.ts ok");
