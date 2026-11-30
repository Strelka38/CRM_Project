import type { Prisma, PrismaClient } from "@prisma/client";
import { zoneDurationDays } from "@/lib/quote-assignment-days";
import {
  annotatePersonnelBlocks,
  collectPersonnelSlotRequests,
  findBestSpecialty,
  normZoneId,
  type PersonnelBlockInput,
  type SpecialtyLinkRow,
} from "@/lib/quote-assignment-slots";
import { blocksInActiveZones, calcBlock } from "@/lib/quote-calc";
import { blockItemKind } from "@/lib/quote-defaults";
import { irkutskDayKey } from "@/lib/timesheet-list";

type Tx = PrismaClient | Prisma.TransactionClient;

type ZoneDays = { id: string; workingDayIndexes: number[] };

/** Ключ коэффициента: должность + зона (null — без зоны). */
function coefKey(specialtyId: string, zoneId: string | null) {
  return `${specialtyId}|${zoneId ?? ""}`;
}

/**
 * Коэффициенты, с которыми смены проданы в смете: должность (+ зона) → коэф строки.
 * Коэф строки — тот же, что в её сумме: ручной или по режиму дня и дням зоны.
 */
export function soldShiftCoefs(
  blocks: PersonnelBlockInput[],
  specialties: SpecialtyLinkRow[],
  eventDays: number,
  zones: ZoneDays[],
): Map<string, number> {
  const out = new Map<string, number>();
  const requests = collectPersonnelSlotRequests(
    annotatePersonnelBlocks(blocks, specialties),
  );
  for (const req of requests) {
    if (req.kind !== "EVENT") continue;
    const specialtyId =
      req.block.linkedSpecialtyId || findBestSpecialty(req.label, specialties)?.id;
    if (!specialtyId) continue;
    const zoneId = normZoneId(req.block.zoneId);
    const { dayCoef } = calcBlock(
      {
        type: "ITEM",
        sortOrder: 0,
        name: req.label,
        qty: req.block.qty ?? 0,
        unitPrice: req.block.unitPrice ?? 0,
        dayMode: req.block.dayMode ?? "FIXED1",
        dayCoefOverride: req.block.dayCoefOverride ?? null,
        itemKind: req.block.itemKind,
      },
      false,
      zoneDurationDays(zoneId, eventDays, zones),
    );
    if (!(dayCoef > 0)) continue;
    for (const key of [coefKey(specialtyId, zoneId), coefKey(specialtyId, null)]) {
      if (!out.has(key)) out.set(key, dayCoef);
    }
  }
  return out;
}

export function soldCoefFor(
  coefs: Map<string, number>,
  specialtyId: string,
  zoneId: string | null | undefined,
): number | null {
  return (
    coefs.get(coefKey(specialtyId, normZoneId(zoneId))) ??
    coefs.get(coefKey(specialtyId, null)) ??
    null
  );
}

/**
 * Будущим мероприятиям ставит коэф смен из сметы, где он ещё не задан.
 * Прошедшие не трогаем: у них остаётся 1, задаётся вручную.
 */
export async function fillFuturePayCoefs(tx: Tx, quoteId: string): Promise<number> {
  const quote = await tx.quote.findUnique({
    where: { id: quoteId },
    select: {
      eventDate: true,
      durationDays: true,
      zones: { select: { id: true, active: true, workingDayIndexes: true } },
      blocks: {
        select: {
          type: true,
          name: true,
          title: true,
          qty: true,
          unitPrice: true,
          dayMode: true,
          dayCoefOverride: true,
          zoneId: true,
          catalogItem: { select: { id: true, name: true, itemKind: true } },
        },
      },
      assignments: {
        where: { kind: "EVENT", payCoef: null },
        select: { id: true, specialtyId: true, zoneId: true },
      },
    },
  });
  if (!quote?.eventDate || quote.assignments.length === 0) return 0;
  if (irkutskDayKey(quote.eventDate) < irkutskDayKey(new Date())) return 0;

  const specialties = await tx.specialty.findMany({
    select: { id: true, name: true, catalogItems: { select: { catalogItemId: true } } },
  });
  const coefs = soldShiftCoefs(
    blocksInActiveZones(quote.zones, quote.blocks).map((b) => ({
      type: b.type,
      name: b.name,
      title: b.title,
      qty: b.qty,
      unitPrice: b.unitPrice,
      dayMode: b.dayMode,
      dayCoefOverride: b.dayCoefOverride,
      itemKind: blockItemKind(b),
      catalogName: b.catalogItem?.name ?? null,
      catalogItemId: b.catalogItem?.id ?? null,
      zoneId: b.zoneId,
    })),
    specialties.map((s) => ({
      id: s.id,
      name: s.name,
      catalogItemIds: s.catalogItems.map((c) => c.catalogItemId),
    })),
    quote.durationDays,
    quote.zones,
  );

  let updated = 0;
  for (const a of quote.assignments) {
    const coef = soldCoefFor(coefs, a.specialtyId, a.zoneId);
    if (coef == null || coef === 1) continue;
    await tx.quoteAssignment.update({ where: { id: a.id }, data: { payCoef: coef } });
    updated += 1;
  }
  return updated;
}
