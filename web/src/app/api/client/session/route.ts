import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { CLIENT_COOKIE, currentClientId, signClientId } from "@/lib/client-session";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { clientSessionCookieOptions } from "@/lib/public-access-policy";
import { shareClearedByLifecycle } from "@/lib/quote-share";

function clientCookieTransport(req: NextRequest) {
  return {
    protocol: req.nextUrl.protocol,
    forwardedProto: req.headers.get("x-forwarded-proto"),
  };
}

function ruUtc(date: Date | null): string {
  if (!date) return "";
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${day}.${month}.${date.getUTCFullYear()}`;
}

const emptyCabinet = {
  account: null,
  profile: null,
  quotes: [],
  requests: [],
  chats: [],
};

export async function GET() {
  await ensureQuoteSchemaColumns();
  const id = await currentClientId();
  if (!id) return NextResponse.json(emptyCabinet);
  const account = await prisma.clientAccount.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      phone: true,
      clientId: true,
      client: {
        select: {
          companyName: true,
          cabinetAbout: true,
          cabinetNote: true,
          eventChat: true,
          legalEntities: {
            orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }],
            take: 1,
            select: { name: true },
          },
          contacts: {
            orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }],
            select: { id: true, name: true, phone: true, email: true },
          },
        },
      },
    },
  });
  if (!account) return NextResponse.json(emptyCabinet);

  const [quotes, requests] = await Promise.all([
    account.clientId
      ? prisma.quote.findMany({
          where: { clientId: account.clientId },
          orderBy: { eventDate: "desc" },
          take: 50,
          select: {
            id: true,
            eventName: true,
            proposalNumber: true,
            date: true,
            lifecycle: true,
            clientBrief: true,
            share: { select: { token: true } },
            comments: {
              orderBy: { createdAt: "desc" },
              take: 1,
              select: { body: true, imageName: true },
            },
          },
        })
      : Promise.resolve([]),
    prisma.quoteRequest.findMany({
      where: { clientAccountId: account.id, quoteId: null },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        id: true,
        body: true,
        eventWhen: true,
        eventDate: true,
        eventEndDate: true,
      },
    }),
  ]);

  const eventChat = account.client?.eventChat ?? false;
  const mappedQuotes = quotes.map((quote) => {
    const last = quote.comments[0];
    const preview = last
      ? last.body.trim().replace(/\s+/g, " ") || last.imageName || "Файл"
      : "";
    return {
      id: quote.id,
      eventName: quote.eventName,
      proposalNumber: quote.proposalNumber,
      date: quote.date,
      lifecycle: quote.lifecycle,
      clientBrief: quote.clientBrief,
      preview: preview.length > 120 ? `${preview.slice(0, 119)}…` : preview,
      href:
        quote.share && !shareClearedByLifecycle(quote.lifecycle)
          ? `/kp/${quote.share.token}`
          : null,
    };
  });

  return NextResponse.json({
    account: {
      id: account.id,
      email: account.email,
      name: account.name,
      phone: account.phone,
      eventChat,
    },
    profile: account.client
      ? {
          companyName: account.client.companyName,
          legalName: account.client.legalEntities[0]?.name ?? "",
          about: account.client.cabinetAbout,
          note: account.client.cabinetNote,
          contacts: account.client.contacts,
        }
      : null,
    quotes: mappedQuotes,
    requests: requests.map((request) => ({
      id: request.id,
      body: request.body,
      title: request.eventWhen.trim() || request.body.split("\n")[0]?.slice(0, 80) || "Заявка",
      when: [ruUtc(request.eventDate), ruUtc(request.eventEndDate)].filter(Boolean).join(" — "),
    })),
    chats: eventChat ? mappedQuotes : [],
  });
}

export async function POST(req: NextRequest) {
  await ensureQuoteSchemaColumns();
  const body = (await req.json()) as {
    email?: string;
    password?: string;
  };
  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";
  if (!email.includes("@") || password.length < 6) {
    return NextResponse.json(
      { error: "Нужны почта и пароль от 6 символов" },
      { status: 400 },
    );
  }

  const account = await prisma.clientAccount.findUnique({ where: { email } });
  if (!account || !(await bcrypt.compare(password, account.passwordHash))) {
    return NextResponse.json({ error: "Неверная почта или пароль" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(
    CLIENT_COOKIE,
    signClientId(account.id),
    clientSessionCookieOptions(clientCookieTransport(req)),
  );
  return res;
}

export async function DELETE(req: NextRequest) {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(
    CLIENT_COOKIE,
    "",
    clientSessionCookieOptions(clientCookieTransport(req), 0),
  );
  return res;
}
