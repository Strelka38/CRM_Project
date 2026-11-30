import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { parseEventDate } from "@/lib/dates";
import { DEFAULT_QUOTE_NOTES } from "@/lib/commercial-terms";
import { DEFAULT_CASHLESS_PERCENT } from "@/lib/pricing";
import { defaultQuoteZones } from "@/lib/quote-defaults";
import {
  defaultDemountDate,
  defaultMountDate,
} from "@/lib/quote-schedule";
import {
  notifyManagersOfNewEvent,
  syncInvoiceNotifications,
} from "@/lib/notifications";
import { nextProposalNumber } from "@/lib/proposal-number";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import {
  formatVacantRoles,
  vacantStaffLabels,
} from "@/lib/staff-slots";
import {
  canSeeAllEvents,
  requireManager,
  requireSession,
} from "@/lib/session";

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

const QUOTE_SEARCH_FIELDS = ["name", "client", "venue", "manager"] as const;
type QuoteSearchField = (typeof QUOTE_SEARCH_FIELDS)[number];

function parseQuoteSearchField(raw: string | null): QuoteSearchField {
  if (
    raw &&
    (QUOTE_SEARCH_FIELDS as readonly string[]).includes(raw)
  ) {
    return raw as QuoteSearchField;
  }
  return "name";
}

/** «81», «№81» и «№ 81» — номер сметы. Смешанный текст остаётся поиском по названию. */
function proposalDigits(query: string): string | null {
  const compact = query.replace(/\s+/g, "");
  const match = compact.match(/^(?:№|#)?(\d+)$/u);
  return match?.[1] ?? null;
}

function insensitiveContains(query: string): Prisma.StringFilter {
  return { contains: query, mode: "insensitive" };
}

function quoteListSearchWhere(
  field: QuoteSearchField,
  query: string,
): Prisma.QuoteWhereInput {
  const text = () => insensitiveContains(query);
  if (field === "client") {
    return {
      OR: [{ client: text() }, { clientRef: { companyName: text() } }],
    };
  }
  if (field === "venue") {
    return {
      OR: [{ place: text() }, { venueRef: { name: text() } }],
    };
  }
  if (field === "manager") {
    return {
      OR: [{ managerName: text() }, { owner: { name: text() } }],
    };
  }
  const or: Prisma.QuoteWhereInput[] = [{ eventName: text() }];
  const digits = proposalDigits(query);
  if (digits) or.push({ proposalNumber: insensitiveContains(digits) });
  return { OR: or };
}

export async function GET(req: NextRequest) {
  try {
    const session = await requireSession();
    await ensureSchemaOnce();
    await syncInvoiceNotifications();

    const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
    if (q) {
      await requireManager();
      const or: Array<Record<string, unknown>> = [
        { eventName: { contains: q, mode: "insensitive" } },
        { date: { contains: q, mode: "insensitive" } },
        { proposalNumber: { contains: q, mode: "insensitive" } },
        { client: { contains: q, mode: "insensitive" } },
      ];
      const dotted = q.match(/^(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?$/);
      if (dotted) {
        const dd = dotted[1].padStart(2, "0");
        const mm = dotted[2].padStart(2, "0");
        const year = dotted[3]
          ? dotted[3].length === 2
            ? `20${dotted[3]}`
            : dotted[3]
          : "";
        or.push({ date: { contains: year ? `${year}-${mm}-${dd}` : `-${mm}-${dd}` } });
      }
      const hits = await prisma.quote.findMany({
        where: { OR: or },
        select: {
          id: true,
          eventName: true,
          date: true,
          proposalNumber: true,
          client: true,
          managerName: true,
        },
        orderBy: [{ eventDate: "desc" }, { updatedAt: "desc" }],
        take: 40,
      });
      return NextResponse.json(hits);
    }

    const from = req.nextUrl.searchParams.get("from");
    const to = req.nextUrl.searchParams.get("to");
    const unpaid = req.nextUrl.searchParams.get("unpaid") === "1";
    const calendar = req.nextUrl.searchParams.get("calendar") === "1";
    const search = req.nextUrl.searchParams.get("search")?.trim() ?? "";
    const searchWhere = search
      ? quoteListSearchWhere(
          parseQuoteSearchField(req.nextUrl.searchParams.get("by")),
          search,
        )
      : {};

    // Неоплаченные — только менеджеры
    if (unpaid) {
      await requireManager();
    }

    // Календарь / менеджер / бригадир: все мероприятия.
    // Список «Мероприятия» у сотрудника: только свои назначения.
    const employeeScope =
      !canSeeAllEvents(session.user.role, session.permissions) && !calendar
        ? { assignments: { some: { userId: session.user.id } } }
        : {};

    const quotes = await prisma.quote.findMany({
      where: {
        ...employeeScope,
        ...searchWhere,
        ...(unpaid
          ? {
              invoiceRequired: true,
              lifecycle: { not: "CANCELLED" },
            }
          : {}),
        ...(from || to
          ? {
              eventDate: {
                ...(from ? { gte: new Date(from) } : {}),
                ...(to ? { lte: new Date(to) } : {}),
              },
            }
          : {}),
      },
      orderBy: unpaid
        ? [{ paid: "asc" }, { eventDate: "desc" }, { updatedAt: "desc" }]
        : calendar
          ? { eventDate: "asc" }
          : { updatedAt: "desc" },
      include: {
        owner: {
          select: {
            id: true,
            name: true,
            email: true,
            owners: true,
            eventColor: true,
          },
        },
        _count: { select: { blocks: true } },
        ...(calendar
          ? {
              assignments: {
                select: {
                  userId: true,
                  isFreelancer: true,
                  kind: true,
                  specialty: { select: { name: true } },
                },
              },
            }
          : {}),
      },
    });
    if (calendar) {
      return NextResponse.json(
        quotes.map((q) => {
          const assignments =
            "assignments" in q && Array.isArray(q.assignments)
              ? q.assignments
              : [];
          const vacant = vacantStaffLabels(assignments);
          const rest = { ...q };
          Reflect.deleteProperty(rest, "assignments");
          return {
            ...rest,
            staffVacantCount: vacant.length,
            staffVacant: formatVacantRoles(vacant),
            mine:
              q.ownerId === session.user.id ||
              assignments.some((a) => a.userId === session.user.id),
          };
        }),
      );
    }
    return NextResponse.json(quotes);
  } catch (e) {
    if (e instanceof Response) return e;
    console.error("GET /api/quotes", e);
    return NextResponse.json(
      { error: "Не удалось загрузить сметы" },
      { status: 500 },
    );
  }
}

const createSchema = z.object({
  eventName: z.string().optional(),
  managerName: z.string().optional(),
  date: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireManager();
    const body = createSchema.parse(await req.json().catch(() => ({})));
    const date = body.date || "";
    const proposalNumber = await nextProposalNumber();
    const quote = await prisma.quote.create({
      data: {
        ownerId: session.user.id,
        proposalNumber,
        eventName: body.eventName || "",
        managerName: body.managerName || session.user.name || "",
        date,
        eventDate: parseEventDate(date),
        mountDate: date ? defaultMountDate(date) : "",
        demountDate: date ? defaultDemountDate(date, 1) : "",
        lifecycle: "CALCULATED",
        discountPercent: 0,
        cashlessPercent: DEFAULT_CASHLESS_PERCENT,
        notes: [...DEFAULT_QUOTE_NOTES],
        zones: {
          create: defaultQuoteZones().map((z) => ({
            name: z.name,
            sortOrder: z.sortOrder,
          })),
        },
      },
      include: { zones: true },
    });

    await notifyManagersOfNewEvent({
      id: quote.id,
      eventName: quote.eventName,
      proposalNumber: quote.proposalNumber,
      ownerId: quote.ownerId,
      date: quote.date,
      managerName: quote.managerName,
    });

    return NextResponse.json(quote, { status: 201 });
  } catch (e) {
    if (e instanceof Response) return e;
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: e.flatten() }, { status: 400 });
    }
    console.error("POST /api/quotes", e);
    return NextResponse.json(
      { error: "Не удалось создать смету" },
      { status: 500 },
    );
  }
}
