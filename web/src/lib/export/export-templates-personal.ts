import { prisma } from "@/lib/db";
import { getOrgSettings } from "@/lib/org-settings";
import {
  EXPORT_TEMPLATES_KEY,
  parsePersonalExportStore,
  personalExportTemplatesKey,
  seedPersonalExportStore,
  serializePersonalExportStore,
  type PersonalExportStore,
} from "@/lib/export/export-templates";
import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

async function lockPersonalKey(tx: Tx, key: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}

async function readSharedStarter(tx: Tx): Promise<PersonalExportStore> {
  const [row, org] = await Promise.all([
    tx.appSetting.findUnique({ where: { key: EXPORT_TEMPLATES_KEY } }),
    getOrgSettings(),
  ]);
  return seedPersonalExportStore(row?.value ?? "[]", org.kpDefaultTemplateId);
}

async function readOrSeed(
  tx: Tx,
  userId: string,
): Promise<PersonalExportStore> {
  const key = personalExportTemplatesKey(userId);
  const row = await tx.appSetting.findUnique({ where: { key } });
  if (row) {
    return (
      parsePersonalExportStore(row.value) ?? {
        templates: [],
        defaultTemplateId: "standard",
      }
    );
  }
  const seeded = await readSharedStarter(tx);
  await tx.appSetting.upsert({
    where: { key },
    create: { key, value: serializePersonalExportStore(seeded) },
    update: { value: serializePersonalExportStore(seeded) },
  });
  return seeded;
}

/** Личный набор менеджера. Первый заход копирует общий стартовый список. */
export async function loadPersonalExportStore(
  userId: string,
): Promise<PersonalExportStore> {
  const id = userId.trim();
  if (!id) return { templates: [], defaultTemplateId: "standard" };
  return prisma.$transaction(async (tx) => {
    await lockPersonalKey(tx, personalExportTemplatesKey(id));
    return readOrSeed(tx, id);
  });
}

/**
 * Чтение без записи. Нет личной записи — null, общий набор не подмешиваем
 * в чужой ответ и не воскрешаем удалённые шаблоны.
 */
export async function readPersonalExportStoreIfPresent(
  userId: string,
): Promise<PersonalExportStore | null> {
  const id = userId.trim();
  if (!id) return null;
  const row = await prisma.appSetting.findUnique({
    where: { key: personalExportTemplatesKey(id) },
  });
  if (!row) return null;
  return (
    parsePersonalExportStore(row.value) ?? {
      templates: [],
      defaultTemplateId: "standard",
    }
  );
}

export async function mutatePersonalExportStore<T>(
  userId: string,
  mutate: (
    store: PersonalExportStore,
  ) =>
    | { store: PersonalExportStore; result: T }
    | { error: string; status: number },
): Promise<{ store: PersonalExportStore; result: T } | { error: string; status: number }> {
  const id = userId.trim();
  if (!id) return { error: "Нет пользователя", status: 401 };
  return prisma.$transaction(async (tx) => {
    const key = personalExportTemplatesKey(id);
    await lockPersonalKey(tx, key);
    const current = await readOrSeed(tx, id);
    const next = mutate(current);
    if ("error" in next) return next;
    await tx.appSetting.upsert({
      where: { key },
      create: { key, value: serializePersonalExportStore(next.store) },
      update: { value: serializePersonalExportStore(next.store) },
    });
    return next;
  });
}

/** Стартовый набор для публичной ссылки, пока менеджер ещё не открывал шаблоны. */
export async function readLegacySharedExportStore(): Promise<PersonalExportStore> {
  const [row, org] = await Promise.all([
    prisma.appSetting.findUnique({ where: { key: EXPORT_TEMPLATES_KEY } }),
    getOrgSettings(),
  ]);
  return seedPersonalExportStore(row?.value ?? "[]", org.kpDefaultTemplateId);
}
