import { createHash } from "node:crypto";

/** Короткий отпечаток текста ТЗ. Пустой и непрочитанный хэш — не «изменение». */
export function briefFingerprint(text: string): string {
  return createHash("sha256").update(text.trim()).digest("hex").slice(0, 16);
}

export function briefChanged(seenHash: string, brief: string): boolean {
  if (!seenHash) return false;
  return seenHash !== briefFingerprint(brief);
}
