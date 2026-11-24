/**
 * The timesheet montage request is its own field and its own label
 * («Табель · просит …»). An older comment view also appended
 * «За монтаж просит N ₽.» onto the note. Drop only that generated suffix.
 */
const MONTAGE_REQUEST_SUFFIX =
  /(?:^|\s+)За монтаж просит\s+\d[\d\s]*₽\.?\s*$/u;

export function stripMontageRequestSentence(text: string): string {
  if (!text) return "";
  const next = text.replace(MONTAGE_REQUEST_SUFFIX, "");
  return next === text ? text : next.trim();
}
