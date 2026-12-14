import { mkdir, writeFile, unlink } from "fs/promises";
import path from "path";
import { randomBytes } from "crypto";
import type { BrandFileKind } from "./brand-public";

export const UPLOAD_ROOT = path.join(process.cwd(), "uploads");

export const ALLOWED_MIME = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "image/png",
  "image/jpeg",
]);

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

const EXT_BY_MIME: Record<string, string> = {
  "application/pdf": ".pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "application/vnd.ms-excel": ".xls",
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

const MIME_BY_EXT: Record<string, string> = {
  ".pdf": "application/pdf",
  ".xlsx":
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xls": "application/vnd.ms-excel",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

export function isAllowedMime(mime: string) {
  return ALLOWED_MIME.has(mime);
}

/** Resolve MIME when browser leaves File.type empty. */
export function resolveUploadMime(file: { type: string; name: string }) {
  if (file.type && isAllowedMime(file.type)) return file.type;
  const ext = path.extname(file.name || "").toLowerCase();
  return MIME_BY_EXT[ext] || "";
}

export const IMAGE_MIME = new Set(["image/png", "image/jpeg"]);

const DOCUMENT_MIME = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
]);

const IMAGE_SIGNATURE_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

/** Имя папки хранения: cuid и такие же id, без разделителей пути. */
export function isSafeUploadId(id: string) {
  return /^[A-Za-z0-9_-]{8,64}$/.test(id);
}

function assertStorageId(id: string) {
  if (!isSafeUploadId(id)) throw new Error("Invalid storage id");
}

function assertBrandKind(kind: string): asserts kind is BrandFileKind {
  if (kind !== "crm" && kind !== "kp" && kind !== "icon") {
    throw new Error("Invalid storage id");
  }
}

function assertFacsimileKind(kind: string): asserts kind is "seal" | "signature" {
  if (kind !== "seal" && kind !== "signature") {
    throw new Error("Invalid storage id");
  }
}

/** JPEG, PNG, WebP, GIF. Документы сюда не попадают. */
export function sniffUploadImageMime(data: Buffer): string | null {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    data.length >= 8 &&
    data[0] === 0x89 &&
    data[1] === 0x50 &&
    data[2] === 0x4e &&
    data[3] === 0x47 &&
    data[4] === 0x0d &&
    data[5] === 0x0a &&
    data[6] === 0x1a &&
    data[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    data.length >= 12 &&
    data.subarray(0, 4).toString("ascii") === "RIFF" &&
    data.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  if (data.length >= 6) {
    const sig = data.subarray(0, 6).toString("ascii");
    if (sig === "GIF87a" || sig === "GIF89a") return "image/gif";
  }
  return null;
}

/** Картинка должна совпасть с сигнатурой. PDF и Excel сохраняются как есть. */
export function assertUploadPayload(mimeType: string, data: Buffer) {
  if (IMAGE_SIGNATURE_MIME.has(mimeType)) {
    if (sniffUploadImageMime(data) !== mimeType) {
      throw new Error("Image signature does not match");
    }
    return;
  }
  if (DOCUMENT_MIME.has(mimeType)) return;
  throw new Error("Unsupported upload type");
}

async function writeStored(
  segments: string[],
  filename: string,
  mimeType: string,
  data: Buffer,
) {
  assertUploadPayload(mimeType, data);
  const dir = path.join(UPLOAD_ROOT, ...segments);
  await mkdir(dir, { recursive: true });
  const absPath = path.join(dir, filename);
  await writeFile(absPath, data);
  const storagePath = path.join(...segments, filename);
  return { storagePath, absPath, filename };
}

function storedName(mimeType: string, fallback = "") {
  const ext = EXT_BY_MIME[mimeType] || fallback;
  return `${Date.now()}-${randomBytes(8).toString("hex")}${ext}`;
}

export async function saveTaskChatUpload(
  entryId: string,
  mimeType: string,
  data: Buffer,
): Promise<{ storagePath: string; absPath: string }> {
  assertStorageId(entryId);
  const filename = storedName(mimeType);
  const stored = await writeStored(["tasks", entryId], filename, mimeType, data);
  return { storagePath: stored.storagePath, absPath: stored.absPath };
}

export async function saveQuoteUpload(
  quoteId: string,
  mimeType: string,
  data: Buffer,
): Promise<{ storagePath: string; absPath: string }> {
  assertStorageId(quoteId);
  const filename = storedName(mimeType);
  const stored = await writeStored(["quotes", quoteId], filename, mimeType, data);
  return { storagePath: stored.storagePath, absPath: stored.absPath };
}

export async function saveCatalogItemPhoto(
  itemId: string,
  mimeType: string,
  data: Buffer,
): Promise<{ storagePath: string; absPath: string }> {
  assertStorageId(itemId);
  const filename = storedName(mimeType);
  const stored = await writeStored(["catalog", itemId], filename, mimeType, data);
  return { storagePath: stored.storagePath, absPath: stored.absPath };
}

export async function saveVenuePhoto(
  venueId: string,
  mimeType: string,
  data: Buffer,
): Promise<{ storagePath: string; filename: string; absPath: string }> {
  assertStorageId(venueId);
  const filename = storedName(mimeType);
  return writeStored(["venues", venueId], filename, mimeType, data);
}

export async function saveEquipmentDocument(
  catalogItemId: string,
  mimeType: string,
  data: Buffer,
): Promise<{ storagePath: string; absPath: string }> {
  assertStorageId(catalogItemId);
  const filename = storedName(mimeType);
  const stored = await writeStored(
    ["equipment", catalogItemId],
    filename,
    mimeType,
    data,
  );
  return { storagePath: stored.storagePath, absPath: stored.absPath };
}

export async function saveEquipmentRepairPhoto(
  repairId: string,
  mimeType: string,
  data: Buffer,
): Promise<{ storagePath: string; absPath: string }> {
  assertStorageId(repairId);
  const filename = storedName(mimeType);
  const stored = await writeStored(["repairs", repairId], filename, mimeType, data);
  return { storagePath: stored.storagePath, absPath: stored.absPath };
}

export async function saveBrandLogo(
  kind: BrandFileKind,
  mimeType: string,
  data: Buffer,
): Promise<{ storagePath: string; absPath: string }> {
  assertBrandKind(kind);
  const ext = EXT_BY_MIME[mimeType] || ".png";
  const filename = `${kind}-${Date.now()}-${randomBytes(4).toString("hex")}${ext}`;
  const stored = await writeStored(["brand"], filename, mimeType, data);
  return { storagePath: stored.storagePath, absPath: stored.absPath };
}

export async function saveLegalEntityImage(
  entityId: string,
  kind: "seal" | "signature",
  mimeType: string,
  data: Buffer,
): Promise<{ storagePath: string; absPath: string }> {
  assertStorageId(entityId);
  assertFacsimileKind(kind);
  const ext = EXT_BY_MIME[mimeType] || ".png";
  const filename = `${kind}-${Date.now()}-${randomBytes(4).toString("hex")}${ext}`;
  const stored = await writeStored(["legal", entityId], filename, mimeType, data);
  return { storagePath: stored.storagePath, absPath: stored.absPath };
}

export function newQrToken() {
  return randomBytes(12).toString("base64url");
}

export function mimeFromStoragePath(storagePath: string) {
  const ext = path.extname(storagePath).toLowerCase();
  return MIME_BY_EXT[ext] || "application/octet-stream";
}

export function resolveUploadPath(storagePath: string) {
  if (!storagePath || storagePath.includes("\0")) {
    throw new Error("Invalid storage path");
  }
  const root = path.resolve(UPLOAD_ROOT);
  const abs = path.resolve(root, storagePath);
  const rel = path.relative(root, abs);
  if (
    rel === "" ||
    rel === ".." ||
    rel.startsWith(`..${path.sep}`) ||
    path.isAbsolute(rel)
  ) {
    throw new Error("Invalid storage path");
  }
  return abs;
}

export async function deleteUploadFile(storagePath: string) {
  try {
    await unlink(resolveUploadPath(storagePath));
  } catch {
    // ignore missing files
  }
}
