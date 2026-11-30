import assert from "node:assert/strict";
import {
  canSeeShiftPay,
  ownersAllowed,
  payoutEventsScope,
  scopeSlotOwners,
} from "./payouts-events";

// Админ без личного ограничения видит все фирмы.
const admin = payoutEventsScope({ admin: true, viewerOwners: [], grant: null });
assert.equal(admin.owners, null);
assert.equal(canSeeShiftPay(admin, ["SHOW_MASTER"]), true);
assert.equal(canSeeShiftPay(admin, []), true);

// Менеджер ДК видит и правит только людей с тегом ДК.
const dk = payoutEventsScope({ admin: false, viewerOwners: ["DIAKOM"], grant: null });
assert.deepEqual(dk.owners, ["DIAKOM"]);
assert.equal(canSeeShiftPay(dk, ["DIAKOM"]), true);
assert.equal(canSeeShiftPay(dk, ["SHOW_MASTER", "DIAKOM"]), true);
assert.equal(canSeeShiftPay(dk, ["NE_EVENT"]), false);
assert.equal(canSeeShiftPay(dk, []), false);
assert.deepEqual(scopeSlotOwners(dk), ["DIAKOM"]);

// Менеджер без тегов не видит чужих сумм.
const none = payoutEventsScope({ admin: false, viewerOwners: [], grant: null });
assert.deepEqual(none.owners, []);
assert.equal(ownersAllowed(none, ["DIAKOM"]), false);

// Личный доступ сужает фирмы менеджера и может закрыть смены сотрудников.
const narrowed = payoutEventsScope({
  admin: false,
  viewerOwners: ["DIAKOM", "NE_EVENT"],
  grant: { owners: ["NE_EVENT"], staff: true, managers: true },
});
assert.deepEqual(narrowed.owners, ["NE_EVENT"]);
const noStaff = payoutEventsScope({
  admin: false,
  viewerOwners: ["DIAKOM"],
  grant: { owners: [], staff: false, managers: true },
});
assert.equal(canSeeShiftPay(noStaff, ["DIAKOM"]), false);

console.log("payouts-events tests ok");
