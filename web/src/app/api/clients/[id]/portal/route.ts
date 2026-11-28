import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";
import { requireDatabaseAccess } from "@/lib/session";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  await requireDatabaseAccess();
  await ensureQuoteSchemaColumns();
  const { id } = await ctx.params;
  const account = await prisma.clientAccount.findFirst({
    where: { clientId: id },
    select: { id: true, email: true },
  });
  return NextResponse.json({ account });
}

export async function PUT(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  await requireDatabaseAccess();
  await ensureQuoteSchemaColumns();
  const { id } = await ctx.params;
  const client = await prisma.client.findUnique({
    where: { id },
    select: { id: true, companyName: true, phone: true },
  });
  if (!client) return NextResponse.json({ error: "Клиент не найден" }, { status: 404 });

  const body = (await req.json()) as { email?: string; password?: string };
  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";
  if (!email.includes("@")) {
    return NextResponse.json({ error: "Нужна почта для входа" }, { status: 400 });
  }

  const current = await prisma.clientAccount.findFirst({ where: { clientId: id } });
  const taken = await prisma.clientAccount.findUnique({ where: { email } });
  if (taken && taken.clientId && taken.clientId !== id) {
    return NextResponse.json(
      { error: "Эта почта уже привязана к другому клиенту" },
      { status: 409 },
    );
  }
  if (!current && !taken && password.length < 6) {
    return NextResponse.json({ error: "Пароль от 6 символов" }, { status: 400 });
  }
  if (password && password.length < 6) {
    return NextResponse.json({ error: "Пароль от 6 символов" }, { status: 400 });
  }

  const passwordHash = password ? await bcrypt.hash(password, 10) : null;
  const data = {
    email,
    name: client.companyName,
    phone: client.phone,
    clientId: id,
    ...(passwordHash ? { passwordHash } : {}),
  };

  if (current) {
    await prisma.clientAccount.update({ where: { id: current.id }, data });
  } else if (taken) {
    await prisma.clientAccount.update({ where: { id: taken.id }, data });
  } else {
    await prisma.clientAccount.create({
      data: { ...data, passwordHash: passwordHash || "" },
    });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  await requireDatabaseAccess();
  await ensureQuoteSchemaColumns();
  const { id } = await ctx.params;
  await prisma.clientAccount.deleteMany({ where: { clientId: id } });
  return NextResponse.json({ ok: true });
}
