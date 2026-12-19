import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { parseEventDate } from "@/lib/dates";
import { ensureDefaultZone, getAccessibleQuote } from "@/lib/quote-access";
import { blocksInActiveZones, toPrismaDayMode } from "@/lib/quote-calc";
import {
  changedQuoteMetaKeys,
  summarizeQuotePatch,
} from "@/lib/quote-history";
import {
  canEditBrief,
  canEditQuoteSchedule,
  forbiddenBrigadierQuotePatchKeys,
  isManager,
  requireManager,
  requireSession,
} from "@/lib/session";
import { getOrgSettings } from "@/lib/org-settings";
import { validateQuoteStock } from "@/lib/stock";
import {
  storedWorkingDayIndexes,
  workingDayCount,
} from "@/lib/quote-assignment-days";
import {
  clearInvoiceDueNotifications,
  notifyBrigadiersOfConfirmedMount,
} from "@/lib/notifications";
import { briefTextsDiffer, scheduleBriefTelegram } from "@/lib/telegram-notify";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { catalogOwnerZod, quoteLifecycleZod } from "@/lib/zod-enums";
import { normalizeOwners } from "@/lib/catalog-owner";
import { isEventColorId } from "@/lib/event-color";
import { isStatsLifecycle } from "@/lib/lifecycle";
import { QUOTE_OWNER_ROLES } from "@/lib/roles";
import { parseZonePricing } from "@/lib/zone-pricing";
import {
  contentRevisionWhere,
  interpretContentRevisionWrite,
  zoneReplaceNeedsRevision,
  type ContentRevisionWriteResult,
} from "@/lib/quote-content-revision";

let ensureOnce: Promise<void> | null = null;

function ensureSchemaOnce() {
  if (!ensureOnce) {
    ensureOnce = ensureQuoteSchemaColumns().catch((e) => {
      ensureOnce = null;
      throw e;
    });
  }
  return ensureOnce;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireSession();
    const { id } = await params;
    await ensureSchemaOnce();
    await ensureDefaultZone(id);
    const quote = await getAccessibleQuote(
      id,
      session.user.id,
      session.user.role,
      session.permissions,
    );
    if (!quote) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json(quote);
  } catch (e) {
    if (e instanceof Response) return e;
    throw e;
  }
}

const zoneSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  sortOrder: z.number().int(),
  active: z.boolean().optional(),
  workingDayIndexes: z.array(z.number().int().min(1).max(366)).optional(),
  pricing: z.unknown().optional(),
});

const blockSchema = z.object({
  id: z.string().optional(),
  type: z.enum(["SECTION", "ITEM", "NOTE", "KIT_HEADER"]),
  sortOrder: z.number().int(),
  title: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
  qty: z.number().optional(),
  unitPrice: z.number().optional(),
  cashlessOverride: z.number().nullable().optional(),
  dayMode: z.string().optional(),
  dayCoefOverride: z.number().nullable().optional(),
  catalogItemId: z.string().nullable().optional(),
  kitId: z.string().nullable().optional(),
  zoneId: z.string().min(1),
  itemKind: z
    .enum([
      "EQUIPMENT",
      "PERSONNEL",
      "SERVICE",
      "CONSUMABLE",
      "COMPONENT",
      "OTHER",
    ])
    .nullable()
    .optional(),
});

const patchSchema = z.object({
  proposalNumber: z.string().optional(),
  eventName: z.string().optional(),
  date: z.string().optional(),
  mountDate: z.string().optional(),
  mountDurationDays: z.number().int().positive().optional(),
  demountDate: z.string().optional(),
  demountDurationDays: z.number().int().positive().optional(),
  time: z.string().optional(),
  place: z.string().optional(),
  venueId: z.string().nullable().optional(),
  client: z.string().optional(),
  clientId: z.string().nullable().optional(),
  contactId: z.string().nullable().optional(),
  requestContact: z.string().max(1000).optional(),
  managerName: z.string().optional(),
  ownerId: z.string().min(1).optional(),
  calendarOwners: z.array(catalogOwnerZod).max(3).optional(),
  eventColor: z
    .string()
    .max(32)
    .optional()
    .refine((v) => v === undefined || v === "" || isEventColorId(v)),
  cashless: z.boolean().optional(),
  cashlessPercent: z.number().min(0).max(99).optional(),
  durationDays: z.number().int().positive().optional(),
  notes: z.array(z.string()).optional(),
  estimateDisclaimer: z.string().max(4000).optional(),
  brief: z.string().max(8000).optional(),
  clientBrief: z.string().max(8000).optional(),
  clientBriefHidden: z.boolean().optional(),
  discountPercent: z.number().min(0).max(100).optional(),
  lifecycle: quoteLifecycleZod.optional(),
  invoiceRequired: z.boolean().optional(),
  invoiceSent: z.boolean().optional(),
  paid: z.boolean().optional(),
  paymentComment: z.string().optional(),
  forceStock: z.boolean().optional(),
  baseContentRevision: z.number().int().nonnegative().optional(),
  zones: z.array(zoneSchema).optional(),
  blocks: z.array(blockSchema).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireSession();
    const manager = isManager(session.user.role);
    if (
      !manager &&
      !canEditBrief(session.user.role) &&
      !canEditQuoteSchedule(session.user.role)
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await ensureSchemaOnce();
    const { id } = await params;
    const existing = await getAccessibleQuote(
      id,
      session.user.id,
      session.user.role,
      session.permissions,
    );
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const body = patchSchema.parse(await req.json());
    const { blocks, zones, baseContentRevision, ...meta } = body;
    delete meta.forceStock;
    if (meta.calendarOwners) {
      meta.calendarOwners = normalizeOwners(meta.calendarOwners);
    }

    if (!manager) {
      if (blocks !== undefined || zones !== undefined) {
        return NextResponse.json(
          { error: "Недостаточно прав для изменения сметы" },
          { status: 403 },
        );
      }
      const forbidden = forbiddenBrigadierQuotePatchKeys(Object.keys(meta));
      if (forbidden.length > 0) {
        return NextResponse.json(
          { error: "Недостаточно прав для изменения этих полей" },
          { status: 403 },
        );
      }
    }

    if (
      meta.clientId !== undefined &&
      meta.clientId !== existing.clientId &&
      meta.contactId === undefined
    ) {
      meta.contactId = null;
    }

    if (meta.clientId) {
      const clientExists = await prisma.client.findUnique({
        where: { id: meta.clientId },
        select: { id: true, companyName: true },
      });
      if (!clientExists) {
        return NextResponse.json(
          { error: "Клиент не найден" },
          { status: 400 },
        );
      }
      if (meta.client === undefined || meta.client.trim() === "") {
        meta.client = clientExists.companyName;
      }
    }

    if (meta.contactId) {
      const clientId =
        meta.clientId !== undefined ? meta.clientId : existing.clientId;
      const contact = clientId
        ? await prisma.clientContact.findFirst({
            where: { id: meta.contactId, clientId },
            select: { id: true },
          })
        : null;
      if (!contact) {
        return NextResponse.json(
          { error: "Контактное лицо не найдено" },
          { status: 400 },
        );
      }
    }

    if (meta.venueId) {
      const venueExists = await prisma.venue.findUnique({
        where: { id: meta.venueId },
        select: { id: true, name: true },
      });
      if (!venueExists) {
        return NextResponse.json(
          { error: "Площадка не найдена" },
          { status: 400 },
        );
      }
      if (meta.place === undefined || meta.place.trim() === "") {
        meta.place = venueExists.name;
      }
    } else if (meta.venueId === null) {
      meta.place = "";
    }

    const nextDate = meta.date !== undefined ? meta.date : existing.date;
    const nextDays =
      meta.durationDays !== undefined ? meta.durationDays : existing.durationDays;
    let nextLifecycle =
      meta.lifecycle !== undefined ? meta.lifecycle : existing.lifecycle;
    if (meta.paid === true && nextLifecycle === "CONFIRMED") {
      nextLifecycle = "COMPLETED";
      meta.lifecycle = "COMPLETED";
    }
    const nextVenueId =
      meta.venueId !== undefined ? meta.venueId : existing.venueId;

    if (isStatsLifecycle(nextLifecycle) && !nextVenueId) {
      return NextResponse.json(
        { error: "Выберите площадку из справочника" },
        { status: 400 },
      );
    }

    if (meta.ownerId) {
      const manager = await prisma.user.findFirst({
        where: { id: meta.ownerId, role: { in: [...QUOTE_OWNER_ROLES] }, active: true },
        select: { id: true, name: true },
      });
      if (!manager) {
        return NextResponse.json(
          { error: "Менеджер не найден" },
          { status: 400 },
        );
      }
      if (meta.managerName === undefined || meta.managerName.trim() === "") {
        meta.managerName = manager.name;
      }
    }

    if (zones && zones.length === 0) {
      return NextResponse.json(
        { error: "Нужна хотя бы одна зона" },
        { status: 400 },
      );
    }

    if (zones && blocks) {
      const zoneIds = new Set(zones.map((z) => z.id));
      for (const b of blocks) {
        if (!zoneIds.has(b.zoneId)) {
          return NextResponse.json(
            { error: "Блок ссылается на неизвестную зону" },
            { status: 400 },
          );
        }
      }
    }

    if (zones && !blocks) {
      const nextIds = new Set(zones.map((z) => z.id));
      for (const ez of existing.zones) {
        if (!nextIds.has(ez.id)) {
          const count = existing.blocks.filter((b) => b.zoneId === ez.id).length;
          if (count > 0) {
            return NextResponse.json(
              { error: `Нельзя удалить непустую зону «${ez.name}»` },
              { status: 400 },
            );
          }
        }
      }
    }

    const eventDate = parseEventDate(nextDate);
    const stockSchedule = {
      date: nextDate,
      eventDate,
      durationDays: nextDays,
      mountDate:
        meta.mountDate !== undefined ? meta.mountDate : existing.mountDate,
      mountDurationDays:
        meta.mountDurationDays !== undefined
          ? meta.mountDurationDays
          : existing.mountDurationDays,
      demountDate:
        meta.demountDate !== undefined
          ? meta.demountDate
          : existing.demountDate,
      demountDurationDays:
        meta.demountDurationDays !== undefined
          ? meta.demountDurationDays
          : existing.demountDurationDays,
    };

    const zoneList = zones ?? existing.zones;
    const blocksForCheck = blocksInActiveZones(
      zoneList,
      (blocks ?? existing.blocks) as Array<{
        type: string;
        zoneId?: string | null;
        catalogItemId?: string | null;
        kitId?: string | null;
        qty?: number | null;
        name?: string | null;
      }>,
    );
    let stockIssues: Awaited<ReturnType<typeof validateQuoteStock>> = [];
    // Инвариант: дефицит склада — warning в JSON, сохранение не блокируется (не 409).
    if (
      (nextLifecycle === "CONFIRMED" || existing.lifecycle === "CONFIRMED") &&
      nextLifecycle !== "CANCELLED"
    ) {
      const deficitScope = (await getOrgSettings()).deficitScope;
      stockIssues = await validateQuoteStock(
        id,
        blocksForCheck,
        stockSchedule,
        zoneList,
        { ignoreOtherQuotes: deficitScope === "project" },
      );
    }

    if (
      zoneReplaceNeedsRevision({
        hasZones: zones !== undefined,
        hasBlocks: blocks !== undefined,
        base: baseContentRevision,
      })
    ) {
      return NextResponse.json(
        { error: "Не указана ревизия документа" },
        { status: 400 },
      );
    }

    const revisionConflict: ContentRevisionWriteResult = await prisma.$transaction(async (tx) => {
      // Ревизия и замена зон/строк — одна транзакция: чужой UPDATE не проходит между ними.
      const claimed = await tx.quote.updateMany({
        where: {
          id,
          ...contentRevisionWhere(baseContentRevision),
        },
        data: {
          ...meta,
          ...(meta.date !== undefined ? { eventDate } : {}),
          ...(nextLifecycle === "COMPLETED" && existing.lifecycle !== "COMPLETED"
            ? { completedAt: new Date() }
            : nextLifecycle !== "COMPLETED" && existing.lifecycle === "COMPLETED"
              ? { completedAt: null }
              : {}),
          contentRevision: { increment: 1 },
        },
      });
      if (claimed.count !== 1) {
        const row = await tx.quote.findUnique({
          where: { id },
          select: { contentRevision: true },
        });
        return interpretContentRevisionWrite({
          updatedCount: claimed.count,
          current: row?.contentRevision ?? null,
        });
      }
      if (nextLifecycle === "COMPLETED") {
        await tx.quoteShare.deleteMany({ where: { quoteId: id } });
      }

      // id строк сохраняем: калькуляция держит владельцев и закуп по blockId.
      // Новые id на каждом автосохранении отвязывали эти правки.
      let keepBlockIds: string[] = [];
      if (zones || blocks) {
        if (blocks && blocks.length > 0) {
          const incoming = [
            ...new Set(
              blocks
                .map((b) => b.id?.trim())
                .filter((blockId): blockId is string => Boolean(blockId)),
            ),
          ];
          if (incoming.length > 0) {
            const foreign = await tx.quoteBlock.findMany({
              where: { id: { in: incoming }, NOT: { quoteId: id } },
              select: { id: true },
            });
            const foreignIds = new Set(foreign.map((row) => row.id));
            keepBlockIds = incoming.filter((blockId) => !foreignIds.has(blockId));
          }
        }
        // Replace blocks first so zone FK can be dropped safely
        await tx.quoteBlock.deleteMany({ where: { quoteId: id } });

        if (blocks) {
          await tx.quoteCalcLineOverride.deleteMany({
            where:
              keepBlockIds.length === 0
                ? { quoteId: id }
                : { quoteId: id, blockId: { notIn: keepBlockIds } },
          });
          await tx.quoteCalcLineSubAllocation.deleteMany({
            where:
              keepBlockIds.length === 0
                ? { quoteId: id }
                : { quoteId: id, blockId: { notIn: keepBlockIds } },
          });
        }

      }

      if (zones) {
        const keepIds = zones.map((z) => z.id);
        await tx.quoteZone.deleteMany({
          where: { quoteId: id, id: { notIn: keepIds } },
        });
        const eventDays = workingDayCount(
          meta.durationDays ?? existing.durationDays,
        );

        for (const z of zones) {
          const workingDayIndexes =
            z.workingDayIndexes !== undefined
              ? storedWorkingDayIndexes(z.workingDayIndexes, eventDays)
              : undefined;
          const pricing =
            z.pricing !== undefined
              ? (parseZonePricing(z.pricing) as Prisma.InputJsonValue)
              : undefined;
          await tx.quoteZone.upsert({
            where: { id: z.id },
            create: {
              id: z.id,
              quoteId: id,
              name: z.name,
              sortOrder: z.sortOrder,
              active: z.active ?? true,
              workingDayIndexes: workingDayIndexes ?? [],
              ...(pricing !== undefined ? { pricing } : {}),
            },
            update: {
              name: z.name,
              sortOrder: z.sortOrder,
              ...(z.active !== undefined ? { active: z.active } : {}),
              ...(workingDayIndexes !== undefined
                ? { workingDayIndexes }
                : {}),
              ...(pricing !== undefined ? { pricing } : {}),
            },
          });
        }
      }

      const keepBlockIdSet = new Set(keepBlockIds);
      if (blocks && blocks.length > 0) {
        const seenIds = new Set<string>();
        await tx.quoteBlock.createMany({
          data: blocks.map((b, index) => {
            const raw = b.id?.trim();
            const blockId =
              raw && keepBlockIdSet.has(raw) && !seenIds.has(raw)
                ? raw
                : undefined;
            if (blockId) seenIds.add(blockId);
            return {
              ...(blockId ? { id: blockId } : {}),
              quoteId: id,
              zoneId: b.zoneId,
              type: b.type,
              sortOrder: b.sortOrder ?? index,
              title: b.title ?? null,
              name: b.name ?? null,
              qty: b.qty ?? 0,
              unitPrice: b.unitPrice ?? 0,
              cashlessOverride: b.cashlessOverride ?? null,
              dayMode: toPrismaDayMode(b.dayMode ?? "HALF_EXTRA"),
              dayCoefOverride: b.dayCoefOverride ?? null,
              catalogItemId: b.catalogItemId ?? null,
              kitId: b.kitId ?? null,
              itemKind: b.itemKind ?? null,
            };
          }),
        });
      }

      const saved = await tx.quote.findUnique({
        where: { id },
        include: {
          zones: { orderBy: { sortOrder: "asc" } },
          blocks: { orderBy: { sortOrder: "asc" } },
        },
      });
      if (saved) {
        const audit = summarizeQuotePatch({
          prevLifecycle: existing.lifecycle,
          nextLifecycle,
          changedMetaKeys: changedQuoteMetaKeys(
            existing as unknown as Record<string, unknown>,
            meta as unknown as Record<string, unknown>,
          ),
          zonesChanged: Boolean(zones),
          zoneCount: zones ? zones.length : null,
          blocksChanged: Boolean(blocks),
          blockCount: blocks ? blocks.length : null,
        });
        await tx.quoteAuditEvent.create({
          data: {
            quoteId: id,
            actorId: session.user.id,
            action: audit.action,
            summary: audit.summary,
            diff: audit.diff,
          },
        });
      }

      if (meta.invoiceSent === false && meta.paid !== true) {
        await tx.quoteAttachment.updateMany({
          where: { quoteId: id },
          data: { invoiceSent: false },
        });
      }

      return { ok: true };
    });

    if (!revisionConflict.ok) {
      if (revisionConflict.status === 404) {
        return NextResponse.json(
          { error: revisionConflict.error },
          { status: 404 },
        );
      }
      return NextResponse.json(
        {
          error: revisionConflict.error,
          contentRevision: revisionConflict.contentRevision,
        },
        { status: 409 },
      );
    }

    if (
      typeof meta.brief === "string" &&
      briefTextsDiffer(existing.brief, meta.brief)
    ) {
      scheduleBriefTelegram(id, session.user.id);
    }

    if (meta.paid === true || meta.invoiceSent === true) {
      await clearInvoiceDueNotifications(id);
    }

    if (
      existing.lifecycle !== "CONFIRMED" &&
      nextLifecycle === "CONFIRMED"
    ) {
      const q = await prisma.quote.findUnique({
        where: { id },
        select: {
          id: true,
          eventName: true,
          proposalNumber: true,
          date: true,
        },
      });
      if (q) {
        await notifyBrigadiersOfConfirmedMount(q);
      }
    }

    const quote = await getAccessibleQuote(
      id,
      session.user.id,
      session.user.role,
      session.permissions,
    );
    return NextResponse.json({
      ...quote,
      stockIssues,
      stockWarning: stockIssues.length > 0,
    });
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: e.flatten() }, { status: 400 });
    }
    throw e;
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireManager();
    const { id } = await params;
    const existing = await getAccessibleQuote(
      id,
      session.user.id,
      session.user.role,
      session.permissions,
    );
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    await prisma.quote.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof Response) return e;
    throw e;
  }
}
