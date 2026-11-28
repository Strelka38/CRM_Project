import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { syncClientContactMirror } from "@/lib/client-contacts";
import { currentClientId } from "@/lib/client-session";
import { ensureQuoteSchemaColumns } from "@/lib/ensure-schema";

const patchSchema = z.object({
  legalName: z.string().max(300),
  about: z.string().max(2000),
  note: z.string().max(4000),
  contacts: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string().max(200),
        phone: z.string().max(80),
        email: z.string().max(200),
      }),
    )
    .max(30),
});

export async function PATCH(req: NextRequest) {
  try {
    await ensureQuoteSchemaColumns();
    const accountId = await currentClientId();
    if (!accountId) {
      return NextResponse.json({ error: "Нужно войти" }, { status: 401 });
    }
    const account = await prisma.clientAccount.findUnique({
      where: { id: accountId },
      select: { clientId: true },
    });
    if (!account?.clientId) {
      return NextResponse.json(
        { error: "Кабинет не привязан к компании" },
        { status: 400 },
      );
    }
    const body = patchSchema.parse(await req.json());
    const clientId = account.clientId;

    await prisma.$transaction(async (tx) => {
      await tx.client.update({
        where: { id: clientId },
        data: {
          cabinetAbout: body.about.trim(),
          cabinetNote: body.note.trim(),
        },
      });

      const legalName = body.legalName.trim();
      const first = await tx.clientLegalEntity.findFirst({
        where: { clientId },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: { id: true },
      });
      if (first) {
        if (legalName) {
          await tx.clientLegalEntity.update({
            where: { id: first.id },
            data: { name: legalName },
          });
        }
      } else if (legalName) {
        await tx.clientLegalEntity.create({
          data: { clientId, name: legalName },
        });
      }

      const existing = await tx.clientContact.findMany({
        where: { clientId },
        select: { id: true },
      });
      const known = new Set(existing.map((row) => row.id));
      const keep = new Set<string>();
      let order = 0;
      for (const row of body.contacts) {
        const name = row.name.trim();
        const phone = row.phone.trim();
        const email = row.email.trim();
        if (!name && !phone && !email) continue;
        if (row.id && known.has(row.id)) {
          keep.add(row.id);
          await tx.clientContact.update({
            where: { id: row.id },
            data: { name, phone, email, sortOrder: order },
          });
        } else {
          const created = await tx.clientContact.create({
            data: { clientId, name, phone, email, sortOrder: order },
          });
          keep.add(created.id);
        }
        order += 1;
      }
      const drop = existing.filter((row) => !keep.has(row.id)).map((row) => row.id);
      if (drop.length > 0) {
        await tx.clientContact.deleteMany({
          where: { id: { in: drop }, clientId },
        });
      }
    });

    await syncClientContactMirror(clientId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: "Проверьте поля профиля" }, { status: 400 });
    }
    console.error("PATCH /api/client/profile", e);
    return NextResponse.json({ error: "Не удалось сохранить" }, { status: 500 });
  }
}
