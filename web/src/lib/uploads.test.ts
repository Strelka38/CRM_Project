import assert from "node:assert/strict";
import { access, rm } from "fs/promises";
import path from "path";
import {
  UPLOAD_ROOT,
  assertUploadPayload,
  isSafeUploadId,
  resolveUploadPath,
  saveBrandLogo,
  saveCatalogItemPhoto,
  saveEquipmentDocument,
  saveEquipmentRepairPhoto,
  saveLegalEntityImage,
  saveQuoteUpload,
  saveTaskChatUpload,
  saveVenuePhoto,
  sniffUploadImageMime,
} from "./uploads";

const id = "uploadtestsafeid01";
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
const gif = Buffer.from("GIF87a");
const webp = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.alloc(4),
  Buffer.from("WEBP"),
]);
const html = Buffer.from("<html></html>");
const pdf = Buffer.from("%PDF-1.4\n");
const xlsx = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const xls = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

assert.equal(isSafeUploadId(id), true);
assert.equal(isSafeUploadId("clh1234567890abcdefghij"), true);
assert.equal(isSafeUploadId("../etc"), false);
assert.equal(isSafeUploadId("quotes/../../etc"), false);
assert.equal(isSafeUploadId("a\\b\\c\\d\\e"), false);
assert.equal(isSafeUploadId("short"), false);
assert.equal(isSafeUploadId(""), false);
assert.equal(isSafeUploadId(".."), false);
assert.equal(isSafeUploadId(`${"a".repeat(65)}`), false);
assert.equal(isSafeUploadId("has.dot.id"), false);

assert.equal(sniffUploadImageMime(png), "image/png");
assert.equal(sniffUploadImageMime(jpeg), "image/jpeg");
assert.equal(sniffUploadImageMime(webp), "image/webp");
assert.equal(sniffUploadImageMime(gif), "image/gif");
assert.equal(sniffUploadImageMime(Buffer.from("GIF89a")), "image/gif");
assert.equal(sniffUploadImageMime(html), null);
assert.equal(sniffUploadImageMime(pdf), null);

assert.doesNotThrow(() => assertUploadPayload("image/png", png));
assert.doesNotThrow(() => assertUploadPayload("image/jpeg", jpeg));
assert.doesNotThrow(() => assertUploadPayload("image/webp", webp));
assert.doesNotThrow(() => assertUploadPayload("image/gif", gif));
assert.throws(() => assertUploadPayload("image/png", html), /Image signature/);
assert.throws(() => assertUploadPayload("image/jpeg", png), /Image signature/);
assert.throws(() => assertUploadPayload("image/webp", png), /Image signature/);
assert.throws(() => assertUploadPayload("text/html", html), /Unsupported upload type/);
assert.throws(() => assertUploadPayload("image/svg+xml", html), /Unsupported upload type/);

assert.doesNotThrow(() => assertUploadPayload("application/pdf", pdf));
assert.doesNotThrow(() => assertUploadPayload("application/pdf", html));
assert.doesNotThrow(() =>
  assertUploadPayload(
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    xlsx,
  ),
);
assert.doesNotThrow(() => assertUploadPayload("application/vnd.ms-excel", xls));
assert.doesNotThrow(() => assertUploadPayload("application/pdf", Buffer.alloc(0)));

const inside = resolveUploadPath(`quotes/${id}/file.png`);
assert.equal(inside.startsWith(`${path.resolve(UPLOAD_ROOT)}${path.sep}`), true);
assert.throws(() => resolveUploadPath("../uploads-evil/file"), /Invalid storage path/);
assert.throws(() => resolveUploadPath("quotes/../../etc/passwd"), /Invalid storage path/);
assert.throws(() => resolveUploadPath("/etc/passwd"), /Invalid storage path/);
assert.throws(() => resolveUploadPath("quotes/file\0.png"), /Invalid storage path/);

async function main() {
const badId = "../etc";
await assert.rejects(() => saveQuoteUpload(badId, "application/pdf", pdf), /Invalid storage id/);
await assert.rejects(() => saveTaskChatUpload(badId, "image/jpeg", jpeg), /Invalid storage id/);
await assert.rejects(() => saveCatalogItemPhoto("a/b/c/d/e", "image/png", png), /Invalid storage id/);
await assert.rejects(() => saveVenuePhoto("short", "image/jpeg", jpeg), /Invalid storage id/);
await assert.rejects(
  () => saveEquipmentDocument("quotes/../x", "application/pdf", pdf),
  /Invalid storage id/,
);
await assert.rejects(
  () => saveEquipmentRepairPhoto("a".repeat(7), "image/png", png),
  /Invalid storage id/,
);
await assert.rejects(
  () => saveLegalEntityImage(badId, "seal", "image/png", png),
  /Invalid storage id/,
);
await assert.rejects(
  () => saveBrandLogo("nope" as "kp", "image/png", png),
  /Invalid storage id/,
);
await assert.rejects(
  () => saveLegalEntityImage(id, "stamp" as "seal", "image/png", png),
  /Invalid storage id/,
);
await assert.rejects(
  () => saveQuoteUpload(id, "image/png", html),
  /Image signature/,
);
await assert.rejects(
  () => saveBrandLogo("kp", "image/png", html),
  /Image signature/,
);
await assert.rejects(
  () => saveCatalogItemPhoto(id, "image/gif", png),
  /Image signature/,
);

await assert.rejects(access(path.join(UPLOAD_ROOT, "quotes", id)));

const attachments = [
  ["application/pdf", pdf, ".pdf"],
  [
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    xlsx,
    ".xlsx",
  ],
  ["application/vnd.ms-excel", xls, ".xls"],
  ["image/png", png, ".png"],
  ["image/jpeg", jpeg, ".jpg"],
] as const;

const written: string[] = [];
try {
  for (const [mime, data, ext] of attachments) {
    const saved = await saveQuoteUpload(id, mime, data);
    written.push(saved.absPath);
    assert.equal(saved.storagePath.startsWith(`quotes${path.sep}${id}${path.sep}`), true);
    assert.equal(saved.storagePath.endsWith(ext), true);
  }
  const photo = await saveCatalogItemPhoto(id, "image/webp", webp);
  written.push(photo.absPath);
  assert.equal(photo.storagePath.endsWith(".webp"), true);
  const repair = await saveEquipmentRepairPhoto(id, "image/gif", Buffer.from("GIF89a"));
  written.push(repair.absPath);
  assert.equal(repair.storagePath.endsWith(".gif"), true);
  const doc = await saveEquipmentDocument(id, "application/pdf", pdf);
  written.push(doc.absPath);
  assert.equal(doc.storagePath.endsWith(".pdf"), true);
  const logo = await saveBrandLogo("kp", "image/webp", webp);
  written.push(logo.absPath);
  assert.equal(logo.storagePath.startsWith(`brand${path.sep}kp-`), true);
  const seal = await saveLegalEntityImage(id, "seal", "image/png", png);
  written.push(seal.absPath);
  assert.equal(seal.storagePath.includes(`${path.sep}seal-`), true);
} finally {
  await rm(path.join(UPLOAD_ROOT, "quotes", id), { recursive: true, force: true });
  await rm(path.join(UPLOAD_ROOT, "catalog", id), { recursive: true, force: true });
  await rm(path.join(UPLOAD_ROOT, "repairs", id), { recursive: true, force: true });
  await rm(path.join(UPLOAD_ROOT, "equipment", id), { recursive: true, force: true });
  await rm(path.join(UPLOAD_ROOT, "legal", id), { recursive: true, force: true });
  for (const file of written) {
    if (file.includes(`${path.sep}brand${path.sep}`)) {
      await rm(file, { force: true });
    }
  }
}
}

void main();
