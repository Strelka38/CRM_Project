import assert from "node:assert/strict";
import {
  asDirectoryRows,
  clientCommentFromFields,
  directoryApiError,
  directoryCreateName,
  findExactNamed,
  namesMatch,
  pickCreatedContactId,
} from "./quote-directory-create";

assert.equal(directoryCreateName("  Ромашка  "), "Ромашка");
assert.equal(namesMatch("ООО Ромашка", "ооо ромашка"), true);
assert.equal(namesMatch("Зал", "Зал 2"), false);

assert.equal(
  findExactNamed(
    [
      { id: "1", companyName: "Ромашка Плюс" },
      { id: "2", companyName: "Ромашка" },
    ],
    "ромашка",
    (row) => row.companyName,
  )?.id,
  "2",
);
assert.equal(
  findExactNamed([{ id: "1", name: "Крокус" }], "  ", (row) => row.name),
  null,
);

assert.equal(clientCommentFromFields("", ""), "");
assert.equal(clientCommentFromFields("@ivan", ""), "Telegram: @ivan");
assert.equal(
  clientCommentFromFields("@ivan", "Позвонить после 18"),
  "Telegram: @ivan\nПозвонить после 18",
);
assert.equal(clientCommentFromFields("", "Только комментарий"), "Только комментарий");

assert.equal(directoryApiError({ error: "Нет доступа" }, "fallback"), "Нет доступа");
assert.equal(directoryApiError({ error: { formErrors: [] } }, "fallback"), "fallback");
assert.equal(directoryApiError(null, "Не удалось создать"), "Не удалось создать");

assert.equal(pickCreatedContactId([{ id: "c1" }], { contactName: "", phone: "" }), null);
assert.equal(
  pickCreatedContactId([{ id: "c1" }], { contactName: "Иван", phone: "" }),
  "c1",
);
assert.equal(
  pickCreatedContactId([{ id: "c1" }], { contactName: "", phone: "+7 900" }),
  "c1",
);
assert.equal(pickCreatedContactId([], { contactName: "Иван", phone: "" }), null);

assert.deepEqual(asDirectoryRows([{ id: "1" }]), [{ id: "1" }]);
assert.deepEqual(asDirectoryRows({ error: "x" }), []);

console.log("quote-directory-create.test.ts ok");
