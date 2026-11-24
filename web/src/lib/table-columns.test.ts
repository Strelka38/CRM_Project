import assert from "node:assert/strict";
import {
  clampColumnWidth,
  columnWidthsCss,
  columnWidthsKey,
  hiddenColumnsCss,
  nextHiddenColumns,
  normalizeColumnWidths,
  normalizeHiddenColumns,
  parseColumnWidths,
  parseHiddenColumns,
} from "./table-columns";

assert.deepEqual(parseHiddenColumns(null), []);
assert.deepEqual(parseHiddenColumns("nope"), []);
assert.deepEqual(parseHiddenColumns('["client","bad key",1,"owner"]'), [
  "client",
  "owner",
]);

assert.equal(
  hiddenColumnsCss("quotes", ["client", "owner"]),
  '[data-cols="quotes"] [data-col="client"],[data-cols="quotes"] [data-col="owner"]{display:none!important}',
);
assert.equal(hiddenColumnsCss("bad id", ["client"]), "");
assert.equal(hiddenColumnsCss("quotes", []), "");

const cols = ["a", "b", "c"];
assert.deepEqual(nextHiddenColumns(cols, [], "b"), ["b"]);
assert.deepEqual(nextHiddenColumns(cols, ["b"], "b"), []);
assert.deepEqual(nextHiddenColumns(cols, ["a", "b"], "c"), ["a", "b"]);
assert.deepEqual(nextHiddenColumns(cols, ["a"], "missing"), ["a"]);

assert.equal(clampColumnWidth(10), 56);
assert.equal(clampColumnWidth(9000), 720);
assert.equal(clampColumnWidth(180.4), 180);
assert.deepEqual(parseColumnWidths(null), {});
assert.deepEqual(parseColumnWidths('{"event":240,"bad key":10,"n":"x"}'), {
  event: 240,
});
assert.equal(
  columnWidthsKey("user-1", "quotes"),
  "crm.tableWidths.v1:user-1:quotes",
);
assert.equal(columnWidthsCss("quotes", {}), "");
assert.match(columnWidthsCss("quotes", { event: 240 }), /min-width:240px/);
assert.match(columnWidthsCss("quotes", { event: 240 }), /table-layout:fixed/);
assert.equal(columnWidthsCss("bad id", { event: 240 }), "");

assert.deepEqual(normalizeHiddenColumns(["stock-r", "client"]), ["client", "stock"]);
assert.deepEqual(normalizeHiddenColumns(["stock", "stock-t"]), ["stock"]);
assert.deepEqual(normalizeHiddenColumns(["event"]), ["event"]);
assert.match(
  hiddenColumnsCss("quote.estimate", ["stock"]),
  /data-col="stock-r".*data-col="stock-rt".*data-col="stock-t"/,
);
assert.equal(hiddenColumnsCss("quote.estimate", ["stock-rt"]).includes("stock-r"), true);

assert.deepEqual(normalizeColumnWidths({ "stock-r": 40, "stock-rt": 40, "stock-t": 40, event: 200 }), {
  event: 200,
  stock: 120,
});
assert.deepEqual(normalizeColumnWidths({ stock: 180, "stock-r": 40 }), { stock: 180 });
const stockCss = columnWidthsCss("spec.lines", { stock: 180 });
assert.match(stockCss, /data-col="stock-r"\]\{width:60px/);
assert.match(stockCss, /data-col="stock-rt"\]\{width:60px/);
assert.match(stockCss, /data-col="stock-t"\]\{width:60px/);
assert.equal(stockCss.includes('[data-col="stock"]'), false);

console.log("table-columns.test.ts ok");
