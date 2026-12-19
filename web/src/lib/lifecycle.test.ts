import assert from "node:assert/strict";
import {
  calculationListFilterValue,
  calculationListLifecycleWhere,
  isCalculationLifecycle,
  isOpenLifecycle,
  isRosterLifecycle,
  isStatsLifecycle,
  lifecycleLabel,
  LIFECYCLE_LABELS,
  OPEN_LIFECYCLES,
  parseLifecycleStatus,
  ROSTER_LIFECYCLES,
  STATS_LIFECYCLES,
} from "./lifecycle";

assert.equal(lifecycleLabel("CONFIRMED"), "Подтверждено");
assert.equal(lifecycleLabel("unknown"), "unknown");
assert.equal(LIFECYCLE_LABELS.CALCULATED, "Посчитано");

assert.equal(parseLifecycleStatus("CONFIRMED"), "CONFIRMED");
assert.equal(parseLifecycleStatus("confirmed"), "CONFIRMED");
assert.equal(parseLifecycleStatus("Подтверждено"), "CONFIRMED");
assert.equal(parseLifecycleStatus(""), "CALCULATED");
assert.equal(parseLifecycleStatus("нет такого", "COMPLETED"), "COMPLETED");

assert.equal(isStatsLifecycle("CONFIRMED"), true);
assert.equal(isStatsLifecycle("COMPLETED"), true);
assert.equal(isStatsLifecycle("CALCULATED"), false);
assert.equal(isStatsLifecycle("CANCELLED"), false);

assert.equal(isRosterLifecycle("CALCULATED"), true);
assert.equal(isRosterLifecycle("CANCELLED"), false);
assert.deepEqual([...ROSTER_LIFECYCLES], ["CALCULATED", "CONFIRMED", "COMPLETED"]);
assert.deepEqual([...STATS_LIFECYCLES], ["CONFIRMED", "COMPLETED"]);
assert.deepEqual([...OPEN_LIFECYCLES], ["CALCULATED", "CONFIRMED"]);
assert.equal(isOpenLifecycle("COMPLETED"), false);
assert.equal(isOpenLifecycle("CONFIRMED"), true);

assert.equal(isCalculationLifecycle("CONFIRMED"), true);
assert.equal(isCalculationLifecycle("COMPLETED"), true);
assert.equal(isCalculationLifecycle("CALCULATED"), false);
assert.equal(isCalculationLifecycle("CANCELLED"), false);
assert.equal(calculationListFilterValue("CALCULATED"), "settlement");
assert.equal(calculationListFilterValue("all"), "settlement");
assert.equal(calculationListFilterValue("COMPLETED"), "COMPLETED");
assert.deepEqual(calculationListLifecycleWhere("CONFIRMED"), {
  lifecycle: "CONFIRMED",
});
assert.deepEqual(calculationListLifecycleWhere("CALCULATED"), {
  lifecycle: { in: [] },
});
assert.deepEqual(calculationListLifecycleWhere("CANCELLED"), {
  lifecycle: { in: [] },
});
assert.deepEqual(calculationListLifecycleWhere("all"), {
  lifecycle: { in: ["CONFIRMED", "COMPLETED"] },
});
assert.deepEqual(calculationListLifecycleWhere("settlement"), {
  lifecycle: { in: ["CONFIRMED", "COMPLETED"] },
});

console.log("lifecycle.test.ts ok");
