import assert from "node:assert/strict";
import {
  DATABASE_BACKUP_KIND,
  DATABASE_BACKUP_VERSION,
  QUOTE_PACK_KIND,
  QUOTE_PACK_VERSION,
  countBackupTables,
  emptyBackupCounts,
} from "./database-backup-format";
import { parseDatabaseBackup } from "./database-backup";
import {
  indexUsersByFio,
  isDatabaseBackupKind,
  isQuotePack,
  parseQuotePack,
  resolveImportedStaff,
  reuseBackupSubcontractors,
} from "./quote-backup";

const v3 = {
  kind: DATABASE_BACKUP_KIND,
  version: 3,
  exportedAt: "2026-09-20T00:00:00.000Z",
  tables: {
    users: [{ id: "u1", email: "a@b.c" }],
    quoteSnapshots: [{ id: "s1", quoteId: "q1" }],
  },
};
const parsed = parseDatabaseBackup(v3);
assert.equal(parsed.version, 3);
assert.equal(parsed.tables.quotes.length, 0);
assert.equal(parsed.tables.quoteBlocks.length, 0);
assert.equal(parsed.tables.quoteAssignments.length, 0);
assert.equal(parsed.tables.quoteSnapshots.length, 1);
assert.equal(parsed.tables.subcontractors.length, 0);
assert.equal(parsed.tables.quoteCalcLineSubAllocations.length, 0);

const counts = countBackupTables(parsed.tables);
assert.equal(counts.quotes, 0);
assert.equal(counts.users, 1);
assert.ok("quotes" in emptyBackupCounts());
assert.equal(DATABASE_BACKUP_VERSION >= 4, true);

const pack = {
  kind: QUOTE_PACK_KIND,
  version: QUOTE_PACK_VERSION,
  exportedAt: "2026-09-20T00:00:00.000Z",
  tables: {
    quotes: [
      {
        id: "q1",
        proposalNumber: "17",
        eventName: "Директор Года",
        lifecycle: "CONFIRMED",
      },
    ],
    quoteBlocks: [
      { id: "b1", quoteId: "q1", type: "SECTION", title: "Звук", sortOrder: 0 },
      { id: "b2", quoteId: "q1", type: "ITEM", name: "Микшер", qty: 1, sortOrder: 1 },
    ],
    quoteAssignments: [
      { id: "a1", quoteId: "q1", specialtyId: "sp1", kind: "EVENT" },
    ],
  },
};
assert.equal(isQuotePack(pack), true);
assert.equal(isDatabaseBackupKind(v3), true);
assert.equal(isQuotePack(v3), false);

const parsedPack = parseQuotePack(pack);
assert.equal(parsedPack.tables.quotes.length, 1);
assert.equal(parsedPack.tables.quoteBlocks.length, 2);
assert.equal(parsedPack.tables.quoteAssignments.length, 1);
assert.equal(parsedPack.tables.quoteZones.length, 0);
assert.equal(parsedPack.tables.subcontractors.length, 0);
assert.equal(parsedPack.tables.quoteCalcLineSubAllocations.length, 0);
assert.equal(reuseBackupSubcontractors(new Map([["s1", "live"]])), true);
assert.equal(reuseBackupSubcontractors(undefined), false);

let threw = false;
try {
  parseQuotePack({ kind: DATABASE_BACKUP_KIND, version: 1, tables: {} });
} catch {
  threw = true;
}
assert.equal(threw, true);

const usersByFio = indexUsersByFio([
  {
    id: "u-artem",
    name: "Стрельченко Артём",
    lastName: "Стрельченко",
    firstName: "Артем",
    patronymic: "Романович",
  },
  {
    id: "u-dup-a",
    name: "Иванов Иван",
    lastName: "Иванов",
    firstName: "Иван",
    patronymic: "",
  },
  {
    id: "u-dup-b",
    name: "Иванов Иван",
    lastName: "",
    firstName: "",
    patronymic: "",
  },
]);

const matched = resolveImportedStaff({
  mappedUserId: null,
  userName: "стрельченко артем романович",
  freelancerName: "",
  isFreelancer: false,
  rateOverride: 5000,
  owners: [],
  userOwners: ["SHOW_MASTER"],
  usersByFio,
});
assert.equal(matched.userId, "u-artem");
assert.equal(matched.isFreelancer, false);
assert.equal(matched.rateOverride, 5000);

const unknown = resolveImportedStaff({
  mappedUserId: "missing",
  userName: "Петров Пётр Петрович",
  freelancerName: "",
  isFreelancer: false,
  rateOverride: 8000,
  owners: [],
  userOwners: ["DIAKOM"],
  usersByFio,
});
assert.equal(unknown.userId, null);
assert.equal(unknown.isFreelancer, true);
assert.equal(unknown.freelancerName, "Петров Пётр Петрович");
assert.equal(unknown.rateOverride, 0);
assert.deepEqual(unknown.owners, ["DIAKOM"]);

const ambiguous = resolveImportedStaff({
  mappedUserId: null,
  userName: "Иванов Иван",
  freelancerName: "",
  isFreelancer: false,
  rateOverride: 1000,
  owners: [],
  userOwners: [],
  usersByFio,
});
assert.equal(ambiguous.isFreelancer, true);
assert.equal(ambiguous.rateOverride, 0);

const legacy = resolveImportedStaff({
  mappedUserId: "u-old",
  userName: "",
  freelancerName: "",
  isFreelancer: false,
  rateOverride: null,
  owners: [],
  userOwners: [],
  usersByFio,
});
assert.equal(legacy.userId, "u-old");
assert.equal(legacy.isFreelancer, false);

console.log("quote-backup.test.ts ok");
