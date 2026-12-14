import assert from "node:assert/strict";
import {
  groupStaffRows,
  staffGroupDutyPay,
  staffGroupRole,
  staffGroupTotal,
} from "./staff-groups";
import type { AssignmentRow } from "./types";

function row(over: Partial<AssignmentRow> & Pick<AssignmentRow, "id" | "userId">): AssignmentRow {
  return {
    userName: "Недосек",
    specialtyId: "s",
    specialtyName: "Видеоинженер",
    kind: "EVENT",
    payMode: "SHIFT",
    hours: null,
    owners: [],
    basePay: 0,
    defaultBase: 0,
    rateOverride: null,
    bonus: 0,
    montageAmount: 0,
    demontageAmount: 0,
    pay: 0,
    ...over,
  };
}

const dmitryMount = row({
  id: "m1",
  userId: "u1",
  kind: "MOUNT",
  specialtyName: "Демонтаж",
  onMount: false,
  onDemount: true,
  basePay: 2250,
  defaultBase: 2250,
  rateOverride: 2250,
  pay: 2250,
});
const andrey = row({
  id: "m2",
  userId: "u2",
  userName: "Андрей",
  kind: "MOUNT",
  specialtyName: "Демонтаж",
  onMount: false,
  onDemount: true,
  basePay: 2250,
  pay: 2250,
});
const kirill = row({
  id: "e2",
  userId: "u3",
  userName: "Кирилл",
  specialtyName: "Видеоинженер",
  basePay: 5000,
  pay: 5000,
  payCoef: 1,
});
const dmitryShow = row({
  id: "e1",
  userId: "u1",
  specialtyName: "Видеоинженер",
  basePay: 7000,
  defaultBase: 7000,
  rateOverride: 7000,
  pay: 7000,
  payCoef: 1,
});

const groups = groupStaffRows([dmitryMount, andrey, kirill, dmitryShow]);
assert.equal(groups.length, 3);
assert.equal(groups[0]?.event?.id, "e1");
assert.equal(groups[0]?.mounts.length, 1);
assert.equal(staffGroupRole(groups[0]!), "Видеоинженер · Демонтаж");
assert.equal(staffGroupDutyPay(groups[0]!), 2250);
assert.equal(staffGroupTotal(groups[0]!), 9250);
assert.equal(groups[1]?.event, null);
assert.equal(groups[1]?.rows[0]?.id, "m2");
assert.equal(groups[2]?.rows[0]?.id, "e2");
assert.equal(
  groups.reduce((sum, group) => sum + staffGroupTotal(group), 0),
  2250 + 2250 + 5000 + 7000,
);

console.log("staff groups ok");
