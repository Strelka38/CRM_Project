import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { CATALOG_OWNERS, type CatalogOwnerValue } from "@/lib/catalog-owner";
import { catalogOwnerAmountsZod, catalogOwnerZod } from "@/lib/zod-enums";
import { applyManagerAgency } from "@/lib/calc-agency";
import {
  buildFreelancerExpenseInputs,
  buildLaborAndMontageBreakdown,
} from "@/lib/calc-labor";
import { buildCalcLines, defaultLineOverride, ownersOnBudgetLine } from "@/lib/calc-lines";
import {
  calcDiscountScale,
  discountedIncome,
  lineDisplayIncome,
  lineRecipientOwners,
  splitLineRecipients,
} from "@/lib/calc-line-split";
import {
  assertKnownSubcontractors,
  lineSubExpense,
  parseSubAllocations,
  previouslyAssignedOnBlock,
} from "@/lib/calc-subcontract";
import { calculationSheetBlock, blocksInActiveZones } from "@/lib/quote-calc";
import { blockItemKind } from "@/lib/quote-defaults";
import {
  montageQuoteBudget,
  personnelBudgetByOwner,
} from "@/lib/quote-assignment-slots";
import { zoneDurationDays } from "@/lib/quote-assignment-days";
import {
  amountsFromOverride,
  attachCogsToBreakdown,
  computeQuoteCalculation,
  equalShares,
} from "@/lib/quote-calculation";
import { assertCalculationInScope } from "@/lib/finance-grant";
import {
  calculationRevisionWhere,
  interpretCalculationRevisionWrite,
  type CalculationRevisionWriteResult,
} from "@/lib/calculation-revision";
import { withQuoteSchema } from "@/lib/ensure-schema";
import { requireCalculationsAccess } from "@/lib/session";
import { employeeRentalComment } from "@/lib/rental-expense";
import { stripMontageRequestSentence } from "@/lib/staff-note";

const companyEnum = catalogOwnerZod;
const amountsZod = catalogOwnerAmountsZod();

const lineOverrideSchema = z.object({
  blockId: z.string().min(1),
  mode: z.enum(["SHARE", "AMOUNT"]),
  ownersCustom: z.boolean(),
  owners: z.array(companyEnum),
  amounts: amountsZod,
  amountSub: z.number().min(0).optional(),
  costOverride: z.number().min(0).nullable().optional(),
  toSub: z.boolean().optional(),
  subAllocations: z
    .array(
      z.object({
        subcontractorId: z.string().min(1),
        amount: z.number().min(0),
      }),
    )
    .optional(),
});

const patchSchema = z.object({
  baseCalculationRevision: z.number().int().nonnegative(),
  sharesCustom: z.boolean().optional(),
  shares: z
    .array(
      z.object({
        company: companyEnum,
        percent: z.number().min(0).max(100),
      }),
    )
    .optional(),
  expenses: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string().min(1),
        amount: z.number().min(0),
        mode: z.enum(["SHARE", "AMOUNT"]).optional(),
        company: companyEnum.nullable().optional(),
        owners: z.array(companyEnum).optional(),
        amounts: amountsZod.optional(),
        sortOrder: z.number().int().optional(),
        payeeKind: z.enum(["NONE", "RENTAL", "COMPENSATION"]).optional(),
        userId: z.string().nullable().optional(),
      }),
    )
    .optional(),
  lineOverrides: z.array(lineOverrideSchema).optional(),
  assignmentPay: z
    .array(
      z.object({
        id: z.string().min(1),
        bonus: z.number().min(0),
        montageAmount: z.number().min(0),
        demontageAmount: z.number().min(0).optional(),
        rateOverride: z.number().min(0).nullable().optional(),
        payCoef: z.number().positive().max(20).nullable().optional(),
        employeeNote: z.string().max(500).optional(),
      }),
    )
    .optional(),
});

async function loadQuote(id: string) {
  return prisma.quote.findUnique({
    where: { id },
    include: {
      owner: {
        select: { id: true, name: true, owners: true, agencyPercent: true },
      },
      zones: { orderBy: { sortOrder: "asc" } },
      blocks: {
        orderBy: { sortOrder: "asc" },
        include: {
          catalogItem: {
            select: {
              id: true,
              name: true,
              itemKind: true,
              owners: true,
              costPrice: true,
              montageCost: true,
              formsMontageTotal: true,
            },
          },
          kit: {
            select: {
              id: true,
              name: true,
              components: {
                select: {
                  qty: true,
                  catalogItem: {
                    select: { owners: true, name: true, montageCost: true },
                  },
                },
              },
            },
          },
        },
      },
      calcShares: { orderBy: { company: "asc" } },
      extraExpenses: { orderBy: { sortOrder: "asc" } },
      calcLineOverrides: true,
      calcLineSubAllocations: true,
      assignments: {
        include: {
          specialty: { select: { id: true, name: true } },
          user: {
            select: {
              id: true,
              name: true,
              owners: true,
              specialties: {
                select: {
                  specialtyId: true,
                  hourlyRate: true,
                  shiftRate: true,
                },
              },
            },
          },
        },
      },
    },
  });
}

function serialize(quote: NonNullable<Awaited<ReturnType<typeof loadQuote>>>) {
  const activeBlocks = blocksInActiveZones(quote.zones, quote.blocks);
  // Слоты без зоны — на всё мероприятие. Слот только выключенной зоны не считаем.
  const activeAssignments = blocksInActiveZones(quote.zones, quote.assignments);
  const lines = buildCalcLines(
    activeBlocks,
    quote.calcLineOverrides,
    quote.calcLineSubAllocations,
  );
  const freelancerExpenses = buildFreelancerExpenseInputs(activeAssignments);
  const extraMapped = quote.extraExpenses.map((e) => ({
    ...e,
    owners: e.owners as CatalogOwnerValue[],
    amounts: amountsFromOverride(e),
  }));
  const baseCalc = computeQuoteCalculation({
    cashless: false,
    cashlessPercent: quote.cashlessPercent,
    durationDays: quote.durationDays,
    discountPercent: quote.discountPercent,
    lines,
    expenses: [...extraMapped, ...freelancerExpenses],
    sharesCustom: quote.sharesCustom,
    customShares: quote.calcShares,
    zones: quote.zones,
  });

  const overrideByBlock = new Map(
    quote.calcLineOverrides.map((o) => [o.blockId, o]),
  );
  const incomeScale = calcDiscountScale(baseCalc.subtotal, baseCalc.payable);

  const zoneById = new Map(quote.zones.map((z) => [z.id, z]));
  const estimateBlocks = quote.blocks
    .filter((b) => b.type !== "NOTE")
    .map((b) => {
      const asItem = b.type === "ITEM" || b.type === "KIT_HEADER";
      const zone = b.zoneId ? zoneById.get(b.zoneId) : undefined;
      const c = calculationSheetBlock(
        {
          ...b,
          type: asItem ? "ITEM" : b.type,
          itemKind: blockItemKind(b),
        },
        zoneDurationDays(b.zoneId, quote.durationDays, quote.zones),
        quote.cashlessPercent,
        zone?.pricing,
      );
      return {
        id: b.id,
        type: b.type,
        zoneId: b.zoneId,
        zoneName: zone?.name ?? "",
        zoneActive: zone ? zone.active !== false : true,
        name: b.name || b.catalogItem?.name || b.kit?.name || "",
        title: b.title,
        qty: b.qty,
        unitPrice: b.unitPrice,
        dayMode: b.dayMode,
        dayCoef: c.dayCoef,
        lineTotal: Math.round(c.lineTotal),
        isKit: Boolean(b.kitId && !b.catalogItemId) || b.type === "KIT_HEADER",
        itemKind: blockItemKind(b),
      };
    });

  const lineDetails = lines
    .map((line) => {
      const { block, catalogOwners, override } = line;
      if (block.type !== "ITEM" && block.type !== "KIT_HEADER") return null;
      const zone = block.zoneId ? zoneById.get(block.zoneId) : undefined;
      const c = calculationSheetBlock(
        { ...block, type: "ITEM" },
        zoneDurationDays(block.zoneId, quote.durationDays, quote.zones),
        quote.cashlessPercent,
        zone?.pricing,
      );
      const lineTotal = Math.round(c.lineTotal);
      if (lineTotal <= 0) return null;
      const kitName =
        quote.blocks.find((x) => x.id === block.id)?.kit?.name ?? null;
      const stored = block.id ? overrideByBlock.get(block.id) : undefined;
      const effective = override ?? defaultLineOverride(catalogOwners, lineTotal);
      const owners = lineRecipientOwners({
        ownersCustom: effective.ownersCustom,
        owners: effective.owners,
        catalogOwners,
      });
      const toSub = Boolean(stored?.toSub ?? effective.toSub);
      const amountSub = Math.max(0, Number(effective.amountSub) || 0);
      const split = splitLineRecipients({
        lineTotal,
        mode: effective.mode === "AMOUNT" ? "AMOUNT" : "SHARE",
        owners,
        amounts: effective.amounts,
        toSub,
        amountSub,
      });
      const subExpense = lineSubExpense({
        toSub,
        allocations: effective.subAllocations,
      });
      const income = lineDisplayIncome({
        lineTotal,
        mode: effective.mode === "AMOUNT" ? "AMOUNT" : "SHARE",
        owners,
        amounts: effective.amounts,
        toSub,
        amountSub,
      });

      return {
        id: block.id,
        name: block.name || block.title || kitName || "Позиция",
        type: block.type,
        itemKind: block.itemKind ?? null,
        lineTotal,
        clientTotal: discountedIncome(lineTotal, incomeScale),
        costTotal: Math.round(subExpense),
        margin: discountedIncome(income, incomeScale),
        costSource: "none",
        costOverride:
          stored?.costOverride == null ? null : Number(stored.costOverride),
        regularCostTotal: 0,
        toSub,
        amountSub,
        subIncome: discountedIncome(split.sub, incomeScale),
        subAllocations: (effective.subAllocations ?? []).map((row) => ({
          subcontractorId: row.subcontractorId,
          amount: Math.max(0, Number(row.amount) || 0),
        })),
        catalogOwners,
        owners,
        ownersCustom: effective.ownersCustom,
        mode: effective.mode,
        amounts: effective.amounts,
        hasOverride: Boolean(stored),
      };
    })
    .filter(Boolean) as Array<{
    id: string;
    name: string;
    type: string;
    itemKind: string | null;
    lineTotal: number;
    clientTotal: number;
    costTotal: number;
    margin: number;
    costSource: string;
    costOverride: number | null;
    regularCostTotal: number;
    toSub: boolean;
    amountSub: number;
    subIncome: number;
    subAllocations: Array<{ subcontractorId: string; amount: number }>;
    catalogOwners: CatalogOwnerValue[];
    owners: CatalogOwnerValue[];
    ownersCustom: boolean;
    mode: "SHARE" | "AMOUNT";
    amounts: ReturnType<typeof amountsFromOverride>;
    hasOverride: boolean;
  }>;

  const revenueByCompany: Partial<Record<CatalogOwnerValue, number>> = {};
  const expensesByCompany: Partial<Record<CatalogOwnerValue, number>> = {};
  for (const b of baseCalc.breakdown) {
    revenueByCompany[b.company] = b.revenue;
    expensesByCompany[b.company] = b.expenses;
  }

  const budgetBlocks = activeBlocks.map((b) => {
    const line = lines.find((item) => item.block.id === b.id);
    return {
      type: b.type,
      name: b.name,
      title: b.title,
      qty: b.qty,
      unitPrice: b.unitPrice,
      dayMode: b.dayMode,
      dayCoefOverride: b.dayCoefOverride,
      itemKind: blockItemKind(b),
      catalogName: b.catalogItem?.name ?? null,
      zoneId: b.zoneId,
      owners: ownersOnBudgetLine(line?.catalogOwners, line?.override),
      montageCost: b.catalogItem?.montageCost ?? null,
      formsMontageTotal: b.catalogItem?.formsMontageTotal ?? false,
      kitComponents: (b.kit?.components ?? []).map((part) => ({
        qty: part.qty,
        montageCost: part.catalogItem?.montageCost ?? null,
      })),
    };
  });
  const montageBudget = montageQuoteBudget(budgetBlocks, quote.durationDays);
  const shiftBudget = personnelBudgetByOwner(
    budgetBlocks,
    quote.durationDays,
    "EVENT",
  );
  const laborMontage = buildLaborAndMontageBreakdown({
    assignments: activeAssignments,
    revenueByCompany,
    expensesByCompany,
    montageBudget: montageBudget.total,
    montageBudgetByCompany: montageBudget.byCompany,
    montageBudgetUntagged: montageBudget.untagged,
    shiftBudget: shiftBudget.total,
    shiftBudgetByCompany: shiftBudget.byCompany,
    shiftBudgetUntagged: shiftBudget.untagged,
  });

  const withPercents = laborMontage.breakdown.map((row) => {
    const base = baseCalc.breakdown.find((b) => b.company === row.company);
    return {
      ...row,
      autoPercent: base?.autoPercent ?? 0,
      percent: base?.percent ?? 0,
    };
  });

  const { breakdown, agency, agencyDeductedTotal } = applyManagerAgency(
    withPercents,
    quote.owner.owners as CatalogOwnerValue[],
    quote.owner.agencyPercent,
  );
  const breakdownWithCogs = attachCogsToBreakdown(breakdown, baseCalc).map(
    (row) => ({
      ...row,
      freelanceCost:
        baseCalc.breakdown.find((b) => b.company === row.company)
          ?.freelanceCost ?? 0,
    }),
  );

  const calc = {
    ...baseCalc,
    laborTotal: laborMontage.laborTotal,
    montageTotal: laborMontage.montageTotal,
    montageBudget: laborMontage.montageBudget,
    montageActual: laborMontage.montageActual,
    montageOverage: laborMontage.montageOverage,
    montageSplit: laborMontage.montageSplit,
    shiftSplit: laborMontage.shiftSplit,
    agencyTotal: agency.total,
    agencyDeductedTotal,
    agency,
    breakdown: breakdownWithCogs,
    // Нетто фирм: выручка − расходы − ЗП − монтажные − агентские (только списанные с фирм менеджера)
    netTotal: Math.round(
      baseCalc.payable -
        baseCalc.cogsTotal -
        baseCalc.expensesTotal -
        laborMontage.laborTotal -
        laborMontage.montageTotal -
        agencyDeductedTotal,
    ),
  };

  return {
    id: quote.id,
    baseCalculationRevision: quote.calculationRevision,
    proposalNumber: quote.proposalNumber,
    eventName: quote.eventName,
    date: quote.date,
    eventDate: quote.eventDate,
    client: quote.client,
    lifecycle: quote.lifecycle,
    paid: quote.paid,
    cashless: quote.cashless,
    durationDays: quote.durationDays,
    discountPercent: quote.discountPercent,
    owner: {
      id: quote.owner.id,
      name: quote.owner.name,
      owners: quote.owner.owners as CatalogOwnerValue[],
      agencyPercent: quote.owner.agencyPercent,
    },
    agency,
    sharesCustom: quote.sharesCustom,
    shares: quote.sharesCustom
      ? quote.calcShares.map((s) => ({
          company: s.company,
          percent: s.percent,
        }))
      : calc.autoShares,
    expenses: quote.extraExpenses.map((e) => {
      const amounts = amountsFromOverride(e);
      const owners =
        e.owners.length > 0
          ? (e.owners as CatalogOwnerValue[])
          : e.company
            ? ([e.company] as CatalogOwnerValue[])
            : [];
      return {
        id: e.id,
        name: e.name,
        amount: e.amount,
        mode: e.mode,
        company: e.company,
        owners,
        amounts,
        payeeKind: e.payeeKind,
        userId: e.userId,
        sortOrder: e.sortOrder,
      };
    }),
    autoExpenses: freelancerExpenses.map((e) => ({
      name: e.name,
      amount: e.amount,
      owners: (e.owners ?? []) as CatalogOwnerValue[],
      sortOrder: e.sortOrder ?? 0,
    })),
    companies: CATALOG_OWNERS,
    estimateBlocks,
    lineDetails,
    assignments: laborMontage.assignmentRows.map((row) => {
      const rentalRows = quote.extraExpenses.filter(
        (e) =>
          e.payeeKind === "RENTAL" &&
          e.userId &&
          e.userId === row.userId,
      );
      return {
        ...row,
        rentalAmount: rentalRows.reduce((sum, e) => sum + e.amount, 0),
        rentalComment: rentalRows
          .map((e) => employeeRentalComment(e.name))
          .filter(Boolean)
          .join("; "),
      };
    }),
    calculation: calc,
  };
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { firmScope } = await requireCalculationsAccess();
    const { id } = await params;
    await assertCalculationInScope(id, firmScope);
    const quote = await withQuoteSchema(() => loadQuote(id));
    if (!quote) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json(serialize(quote));
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("GET /api/calculations/[id]", e);
    return NextResponse.json(
      { error: "Не удалось загрузить калькуляцию" },
      { status: 500 },
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { firmScope } = await requireCalculationsAccess();
    const { id } = await params;
    await assertCalculationInScope(id, firmScope);
    const body = patchSchema.parse(await req.json());

    const existing = await withQuoteSchema(() =>
      prisma.quote.findUnique({
        where: { id },
        include: {
          zones: true,
          blocks: {
            include: {
              catalogItem: { select: { owners: true, costPrice: true, itemKind: true } },
              kit: {
                select: {
                  components: {
                    select: { catalogItem: { select: { owners: true } } },
                  },
                },
              },
            },
          },
          calcShares: true,
          calcLineOverrides: true,
          calcLineSubAllocations: true,
        },
      }),
    );
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const activeBlocks = blocksInActiveZones(existing.zones, existing.blocks);
    const activeBlockIds = new Set(activeBlocks.map((b) => b.id));

    if (body.lineOverrides) {
      const incomingIds = new Set<string>();
      for (const row of body.lineOverrides) {
        if (!activeBlockIds.has(row.blockId)) continue;
        if (row.subAllocations) {
          const parsed = parseSubAllocations(row.subAllocations);
          if (!parsed.ok) {
            return NextResponse.json({ error: parsed.error }, { status: 400 });
          }
          for (const alloc of parsed.allocations) {
            incomingIds.add(alloc.subcontractorId);
          }
        }
      }
      if (incomingIds.size > 0) {
        const found = await withQuoteSchema(() =>
          prisma.subcontractor.findMany({
            where: { id: { in: [...incomingIds] } },
            select: { id: true, active: true },
          }),
        );
        const knownIds = new Set(found.map((row) => row.id));
        const activeIds = new Set(
          found.filter((row) => row.active).map((row) => row.id),
        );
        for (const row of body.lineOverrides) {
          if (!row.subAllocations) continue;
          const parsed = parseSubAllocations(row.subAllocations);
          if (!parsed.ok) {
            return NextResponse.json({ error: parsed.error }, { status: 400 });
          }
          const err = assertKnownSubcontractors(
            parsed.allocations,
            knownIds,
            previouslyAssignedOnBlock(
              existing.calcLineSubAllocations,
              row.blockId,
            ),
            activeIds,
          );
          if (err) {
            return NextResponse.json({ error: err }, { status: 400 });
          }
        }
      }
    }

    // Ревизия калькуляции и замена долей, расходов, overrides и оплаты смен —
    // одна транзакция. Несовпадение базы — 409, дочерние строки не пишутся.
    const write: CalculationRevisionWriteResult = await prisma.$transaction(async (tx) => {
      const claimed = await tx.quote.updateMany({
        where: {
          id,
          ...calculationRevisionWhere(body.baseCalculationRevision),
        },
        data: { calculationRevision: { increment: 1 } },
      });
      if (claimed.count !== 1) {
        const row = await tx.quote.findUnique({
          where: { id },
          select: { calculationRevision: true },
        });
        return interpretCalculationRevisionWrite({
          updatedCount: claimed.count,
          current: row?.calculationRevision ?? null,
        });
      }

      // Меняем доли только при явном sharesCustom (не при сохранении премий/строк)
      if (body.sharesCustom === false) {
        await tx.quoteCalcShare.deleteMany({ where: { quoteId: id } });
        await tx.quote.update({
          where: { id },
          data: { sharesCustom: false },
        });
      } else if (body.sharesCustom === true) {
        let shares = body.shares;
        if (!shares || shares.length === 0) {
          const lines = buildCalcLines(
            activeBlocks,
            existing.calcLineOverrides,
            existing.calcLineSubAllocations,
          );
          const auto = computeQuoteCalculation({
            cashless: false,
            cashlessPercent: existing.cashlessPercent,
            durationDays: existing.durationDays,
            discountPercent: existing.discountPercent,
            lines,
            expenses: [],
            sharesCustom: false,
            zones: existing.zones,
          });
          shares =
            auto.autoShares.length > 0
              ? auto.autoShares
              : equalShares(["SHOW_MASTER", "DIAKOM", "NE_EVENT"]);
        }
        const percentSum = shares.reduce((s, x) => s + x.percent, 0);
        if (percentSum <= 0) {
          throw new Error("SHARES_SUM");
        }
        await tx.quote.update({
          where: { id },
          data: { sharesCustom: true },
        });
        await tx.quoteCalcShare.deleteMany({ where: { quoteId: id } });
        await tx.quoteCalcShare.createMany({
          data: shares.map((s) => ({
            quoteId: id,
            company: s.company,
            percent: s.percent,
          })),
        });
      }

      if (body.expenses) {
        await tx.quoteExtraExpense.deleteMany({ where: { quoteId: id } });
        if (body.expenses.length > 0) {
          await tx.quoteExtraExpense.createMany({
            data: body.expenses.map((e, i) => {
              const mode = e.mode ?? "SHARE";
              const amounts = e.amounts ?? {
                SHOW_MASTER: 0,
                DIAKOM: 0,
                NE_EVENT: 0,
              };
              const amountSum =
                amounts.SHOW_MASTER + amounts.DIAKOM + amounts.NE_EVENT;
              const owners = e.owners ?? [];
              const payeeKind = e.payeeKind ?? "NONE";
              return {
                ...(e.id ? { id: e.id } : {}),
                quoteId: id,
                name: e.name.trim(),
                payeeKind,
                userId:
                  payeeKind === "NONE" ? null : e.userId?.trim() || null,
                amount:
                  mode === "AMOUNT"
                    ? amountSum
                    : e.amount,
                mode,
                company: owners.length === 1 ? owners[0] : (e.company ?? null),
                owners,
                amountShowMaster: amounts.SHOW_MASTER,
                amountDiakom: amounts.DIAKOM,
                amountNeEvent: amounts.NE_EVENT,
                sortOrder: e.sortOrder ?? i,
              };
            }),
          });
        }
      }

      if (body.lineOverrides) {
        // Правки выключенной зоны не перезаписываем и не подмешиваем в расчёт.
        const valid = body.lineOverrides.filter((o) =>
          activeBlockIds.has(o.blockId),
        );
        const storedByBlock = new Map(
          existing.calcLineOverrides.map((o) => [o.blockId, o]),
        );
        const preserved = existing.calcLineOverrides.filter(
          (o) => !activeBlockIds.has(o.blockId),
        );
        await tx.quoteCalcLineOverride.deleteMany({ where: { quoteId: id } });
        const kept = preserved.map((o) => ({
          quoteId: id,
          blockId: o.blockId,
          mode: o.mode,
          ownersCustom: o.ownersCustom,
          owners: o.owners,
          amountShowMaster: o.amountShowMaster,
          amountDiakom: o.amountDiakom,
          amountNeEvent: o.amountNeEvent,
          amountSub: o.amountSub,
          costOverride: o.costOverride,
          toSub: o.toSub,
        }));
        const incoming = valid.map((o) => {
          const stored = storedByBlock.get(o.blockId);
          return {
            quoteId: id,
            blockId: o.blockId,
            mode: o.mode,
            ownersCustom: o.ownersCustom,
            owners: o.owners,
            amountShowMaster: o.amounts.SHOW_MASTER,
            amountDiakom: o.amounts.DIAKOM,
            amountNeEvent: o.amounts.NE_EVENT,
            amountSub: Math.max(0, Number(o.amountSub ?? stored?.amountSub) || 0),
            // Старую себестоимость не переписываем: поле больше не участвует в расчёте.
            costOverride: stored?.costOverride ?? null,
            toSub: o.toSub ?? stored?.toSub ?? false,
          };
        });
        if (kept.length + incoming.length > 0) {
          await tx.quoteCalcLineOverride.createMany({
            data: [...kept, ...incoming],
          });
        }

        const replaceAllocBlocks = valid
          .filter((o) => o.subAllocations !== undefined)
          .map((o) => o.blockId);
        if (replaceAllocBlocks.length > 0) {
          await tx.quoteCalcLineSubAllocation.deleteMany({
            where: { quoteId: id, blockId: { in: replaceAllocBlocks } },
          });
          const allocRows = valid.flatMap((o) => {
            if (o.subAllocations === undefined) return [];
            const parsed = parseSubAllocations(o.subAllocations);
            if (!parsed.ok) return [];
            return parsed.allocations.map((alloc) => ({
              quoteId: id,
              blockId: o.blockId,
              subcontractorId: alloc.subcontractorId,
              amount: alloc.amount,
            }));
          });
          if (allocRows.length > 0) {
            await tx.quoteCalcLineSubAllocation.createMany({ data: allocRows });
          }
        }
      }

      if (body.assignmentPay) {
        for (const row of body.assignmentPay) {
          await tx.quoteAssignment.updateMany({
            where: { id: row.id, quoteId: id },
            data: {
              bonus: Math.max(0, row.bonus),
              montageAmount: Math.max(0, row.montageAmount),
              ...(row.demontageAmount !== undefined
                ? { demontageAmount: Math.max(0, row.demontageAmount) }
                : {}),
              ...(row.rateOverride !== undefined
                ? {
                    rateOverride:
                      row.rateOverride == null
                        ? null
                        : Math.max(0, row.rateOverride),
                  }
                : {}),
              ...(row.payCoef !== undefined ? { payCoef: row.payCoef } : {}),
              ...(row.employeeNote !== undefined
                ? {
                    employeeNote: stripMontageRequestSentence(row.employeeNote)
                      .trim()
                      .slice(0, 500),
                  }
                : {}),
            },
          });
        }
      }
      return { ok: true };
    });

    if (!write.ok) {
      if (write.status === 404) {
        return NextResponse.json({ error: write.error }, { status: 404 });
      }
      return NextResponse.json(
        {
          error: write.error,
          baseCalculationRevision: write.calculationRevision,
        },
        { status: 409 },
      );
    }

    const quote = await withQuoteSchema(() => loadQuote(id));
    return NextResponse.json(serialize(quote!));
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: e.flatten() }, { status: 400 });
    }
    if (e instanceof Error && e.message === "SHARES_SUM") {
      return NextResponse.json(
        { error: "Сумма долей должна быть больше 0" },
        { status: 400 },
      );
    }
    console.error("PATCH /api/calculations/[id]", e);
    return NextResponse.json(
      { error: "Не удалось сохранить калькуляцию" },
      { status: 500 },
    );
  }
}
