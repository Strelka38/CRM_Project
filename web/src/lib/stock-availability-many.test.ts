/**
 * Сверка getAvailability (запрос на позицию) и getAvailabilityMany
 * на синтетике в локальной БД crm_stock_avail_batch.
 * crm_event и удалённые базы не используются.
 *
 * Число SQL — это Execute и Simple Query в протоколе Postgres
 * (каждый выполненный statement, включая include Prisma).
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import net from "node:net";
import { fileURLToPath } from "node:url";
import { parseEventDate } from "./dates";

const SCRATCH_DB = "crm_stock_avail_batch";
const webRoot = fileURLToPath(new URL("../..", import.meta.url));

const mic = "stb-mic";
const stand = "stb-stand";
const cable = "stb-cable";
const spare = "stb-spare";
const dead = "stb-dead";
const zoom = "stb-zoom";
const engineer = "stb-engineer";
const other = "stb-other";
const missing = "stb-missing";

function redact(text: string): string {
  return text.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgresql://***");
}

function mustDate(raw: string): Date {
  const date = parseEventDate(raw);
  if (!date) throw new Error(`bad date ${raw}`);
  return date;
}

function utcDay(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

function scratchUrl(): string {
  const envPath = fileURLToPath(new URL("../../.env", import.meta.url));
  const line = readFileSync(envPath, "utf8")
    .split("\n")
    .find((row) => row.startsWith("DATABASE_URL="));
  if (!line) throw new Error("web/.env has no DATABASE_URL");
  let raw = line.slice("DATABASE_URL=".length).trim();
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    raw = raw.slice(1, -1);
  }
  const url = new URL(raw);
  if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error("refusing to derive a scratch DB from a non-local DATABASE_URL");
  }
  if (url.pathname === `/${SCRATCH_DB}`) {
    throw new Error("DATABASE_URL already points at the scratch database");
  }
  url.pathname = `/${SCRATCH_DB}`;
  url.hostname = "127.0.0.1";
  url.port = url.port || "5432";
  if (!url.toString().includes(SCRATCH_DB) || url.toString().includes("crm_event")) {
    throw new Error("scratch URL check failed");
  }
  return url.toString();
}

function psql(sql: string) {
  const res = spawnSync(
    "psql",
    ["-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", sql],
    { encoding: "utf8" },
  );
  if (res.status !== 0) {
    throw new Error(redact(`${res.stdout ?? ""}\n${res.stderr ?? ""}`));
  }
}

function pushSchema(databaseUrl: string) {
  const prismaBin = fileURLToPath(
    new URL("../../node_modules/.bin/prisma", import.meta.url),
  );
  const res = spawnSync(
    prismaBin,
    ["db", "push", "--skip-generate", "--accept-data-loss"],
    {
      cwd: webRoot,
      encoding: "utf8",
      env: { ...process.env, DATABASE_URL: databaseUrl },
    },
  );
  if (res.status !== 0) {
    throw new Error(
      redact(`prisma db push failed\n${res.stdout ?? ""}\n${res.stderr ?? ""}`),
    );
  }
}

type SqlStats = { exec: number; queries: string[] };

function startSqlProxy(targetPort: number) {
  const stats: SqlStats = { exec: 0, queries: [] };
  const sockets = new Set<net.Socket>();
  const server = net.createServer((client) => {
    sockets.add(client);
    const upstream = net.connect({ host: "127.0.0.1", port: targetPort });
    sockets.add(upstream);
    const drop = () => {
      sockets.delete(client);
      sockets.delete(upstream);
    };
    client.on("close", drop);
    upstream.on("close", drop);
    client.on("error", () => upstream.destroy());
    upstream.on("error", () => client.destroy());
    upstream.on("data", (chunk) => {
      if (!client.destroyed) client.write(chunk);
    });

    let buf = Buffer.alloc(0);
    let phase: "init" | "ready" = "init";
    let upReady = false;
    const queue: Buffer[] = [];
    const forward = (chunk: Buffer) => {
      const copy = Buffer.from(chunk);
      if (!upReady) queue.push(copy);
      else upstream.write(copy);
    };
    upstream.on("connect", () => {
      upReady = true;
      for (const chunk of queue) upstream.write(chunk);
      queue.length = 0;
    });

    const cstring = (packet: Buffer, offset: number) => {
      const end = packet.indexOf(0, offset);
      if (end < 0) return null;
      return { text: packet.toString("utf8", offset, end), next: end + 1 };
    };

    const pump = () => {
      while (true) {
        if (phase === "init") {
          if (buf.length < 4) return;
          const len = buf.readInt32BE(0);
          if (len < 8) {
            client.destroy();
            upstream.destroy();
            return;
          }
          if (buf.length < len) return;
          const code = buf.readInt32BE(4);
          // SSLRequest / GSSENCRequest — продолжаем без шифрования.
          if ((code === 80877103 || code === 80877104) && len === 8) {
            client.write("N");
            buf = buf.subarray(8);
            continue;
          }
          forward(buf.subarray(0, len));
          buf = buf.subarray(len);
          phase = "ready";
          continue;
        }
        if (buf.length < 5) return;
        const type = buf[0]!;
        const len = buf.readInt32BE(1);
        if (len < 4) {
          client.destroy();
          upstream.destroy();
          return;
        }
        const total = 1 + len;
        if (buf.length < total) return;
        const msg = buf.subarray(0, total);
        if (type === 0x51) {
          stats.exec += 1;
          const query = cstring(msg, 5);
          if (query?.text) stats.queries.push(query.text);
        } else if (type === 0x50) {
          const name = cstring(msg, 5);
          const query = name && cstring(msg, name.next);
          if (query?.text) stats.queries.push(query.text);
        } else if (type === 0x45) {
          stats.exec += 1;
        }
        forward(msg);
        buf = buf.subarray(total);
      }
    };

    client.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      pump();
    });
  });

  return {
    listen(): Promise<number> {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
          const addr = server.address();
          if (!addr || typeof addr === "string") {
            reject(new Error("sql proxy has no port"));
            return;
          }
          resolve(addr.port);
        });
      });
    },
    reset() {
      stats.exec = 0;
      stats.queries = [];
    },
    snapshot(): SqlStats {
      return { exec: stats.exec, queries: stats.queries.slice() };
    },
    close(): Promise<void> {
      for (const socket of sockets) socket.destroy();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

function histogram(queries: string[]): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const query of queries) {
    const key = query
      .replace(/\$\d+/g, "$#")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 110);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

type Reservation = {
  source: string;
  quoteId: string;
  proposalNumber: string;
  eventName: string;
  client: string;
  date: string;
  lifecycle: string;
  qty: number;
  dailyQty: Record<string, number>;
};

type Availability = {
  id: string;
  name: string;
  stockQty: number;
  itemKind: string;
  basePrice: number;
  reserved: number;
  available: number;
  unlimited: boolean;
  reservations: Reservation[];
};

function canon(av: Availability | null | undefined) {
  if (!av) return null;
  return {
    id: av.id,
    name: av.name,
    stockQty: av.stockQty,
    itemKind: av.itemKind,
    basePrice: av.basePrice,
    reserved: av.reserved,
    available: av.available,
    unlimited: av.unlimited,
    reservations: av.reservations
      .map((row) => ({
        ...row,
        dailyQty: Object.fromEntries(
          Object.entries(row.dailyQty).sort(([a], [b]) => a.localeCompare(b)),
        ),
      }))
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date, "ru") ||
          a.source.localeCompare(b.source) ||
          a.quoteId.localeCompare(b.quoteId),
      ),
  };
}

function dayTotals(rows: Array<{ dailyQty: Record<string, number> }>) {
  const byDay: Record<string, number> = {};
  for (const row of rows) {
    for (const [day, qty] of Object.entries(row.dailyQty)) {
      byDay[day] = (byDay[day] || 0) + qty;
    }
  }
  return byDay;
}

async function main() {
  const directUrl = scratchUrl();
  psql(`DROP DATABASE IF EXISTS ${SCRATCH_DB} WITH (FORCE)`);
  psql(`CREATE DATABASE ${SCRATCH_DB}`);
  const proxy = startSqlProxy(5432);
  let prisma: { $disconnect(): Promise<void> } | null = null;
  try {
    pushSchema(directUrl);
    const port = await proxy.listen();
    const proxied = new URL(directUrl);
    proxied.port = String(port);
    process.env.DATABASE_URL = proxied.toString();

    const db = await import("./db");
    prisma = db.prisma;
    const stock = await import("./stock");
    const {
      getAvailability,
      getAvailabilityMany,
      validateQuoteStock,
    } = stock;

    const probe = await db.prisma.$queryRaw<{ db: string }[]>`
      SELECT current_database() AS db
    `;
    assert.equal(probe[0]?.db, SCRATCH_DB);
    const probeSql = proxy.snapshot().exec;
    assert.ok(probeSql >= 1, `sql proxy saw ${probeSql} statements on SELECT 1`);
    proxy.reset();

    const user = await db.prisma.user.create({
      data: {
        id: "stb-user",
        email: "stb-avail@example.com",
        name: "Склад",
        passwordHash: "x",
        role: "ADMIN",
      },
    });
    const category = await db.prisma.catalogCategory.create({
      data: { id: "stb-cat", name: "Склад", path: "stb-stock" },
    });
    const client = await db.prisma.client.create({
      data: { id: "stb-client", companyName: "Рок-н-ролл" },
    });

    async function item(
      id: string,
      name: string,
      stockQty: number,
      itemKind: "EQUIPMENT" | "SERVICE" | "PERSONNEL",
      basePrice = 0,
    ) {
      await db.prisma.catalogItem.create({
        data: {
          id,
          categoryId: category.id,
          name,
          stockQty,
          itemKind,
          basePrice,
        },
      });
    }

    await item(mic, "Микрофон", 10, "EQUIPMENT", 100);
    await item(stand, "Стойка", 4, "EQUIPMENT", 20);
    await item(cable, "Кабель", 20, "EQUIPMENT", 5);
    await item(spare, "Запас", 7, "EQUIPMENT");
    await item(dead, "Пустой", 0, "EQUIPMENT");
    await item(zoom, "Zoom", 0, "SERVICE", 3000);
    await item(engineer, "Инженер", 3, "PERSONNEL", 8000);
    await item(other, "Чужой", 5, "EQUIPMENT");

    const vocal = await db.prisma.kit.create({
      data: {
        id: "stb-kit-vocal",
        name: "Вокал",
        components: {
          create: [
            { catalogItemId: mic, qty: 2 },
            { catalogItemId: cable, qty: 1 },
          ],
        },
      },
    });
    const foreignKit = await db.prisma.kit.create({
      data: {
        id: "stb-kit-other",
        name: "Чужой комплект",
        components: { create: [{ catalogItemId: other, qty: 3 }] },
      },
    });

    async function makeQuote(data: {
      id: string;
      date: string;
      durationDays?: number;
      lifecycle?: "CONFIRMED" | "CALCULATED" | "CANCELLED" | "COMPLETED";
      eventDate?: Date | null;
      mountDate?: string;
      mountDurationDays?: number;
      zones?: Array<{
        name: string;
        active?: boolean;
        workingDayIndexes?: number[];
      }>;
      blocks: Array<{
        qty: number;
        catalogItemId?: string;
        kitId?: string;
        zone?: string;
        type?: "ITEM" | "NOTE" | "KIT_HEADER";
        name?: string;
      }>;
    }) {
      const quote = await db.prisma.quote.create({
        data: {
          id: data.id,
          ownerId: user.id,
          proposalNumber: data.id,
          eventName: data.id,
          client: "Синтетика",
          date: data.date,
          eventDate:
            data.eventDate === undefined ? mustDate(data.date) : data.eventDate,
          durationDays: data.durationDays ?? 1,
          lifecycle: data.lifecycle ?? "CONFIRMED",
          mountDate: data.mountDate ?? "",
          mountDurationDays: data.mountDurationDays ?? 1,
          zones: {
            create: (data.zones ?? []).map((zone, index) => ({
              name: zone.name,
              sortOrder: index,
              active: zone.active !== false,
              workingDayIndexes: zone.workingDayIndexes ?? [],
            })),
          },
        },
        include: { zones: true },
      });
      const zoneId = new Map(quote.zones.map((zone) => [zone.name, zone.id]));
      if (data.blocks.length) {
        await db.prisma.quoteBlock.createMany({
          data: data.blocks.map((block, index) => {
            if (block.zone && !zoneId.has(block.zone)) {
              throw new Error(`unknown zone ${block.zone}`);
            }
            return {
              quoteId: quote.id,
              zoneId: block.zone ? zoneId.get(block.zone)! : null,
              type: block.type ?? "ITEM",
              sortOrder: index,
              name: block.name ?? null,
              qty: block.qty,
              catalogItemId: block.catalogItemId ?? null,
              kitId: block.kitId ?? null,
            };
          }),
        });
      }
      return quote;
    }

    await makeQuote({
      id: "stb-zones",
      date: "10.06.2026",
      durationDays: 3,
      zones: [
        { name: "A", workingDayIndexes: [1] },
        { name: "B", workingDayIndexes: [3] },
        { name: "C", active: false, workingDayIndexes: [2] },
      ],
      blocks: [
        { zone: "A", catalogItemId: mic, qty: 3, name: "Микрофон" },
        { zone: "B", catalogItemId: mic, qty: 4, name: "Микрофон" },
        { zone: "C", catalogItemId: mic, qty: 100, name: "Микрофон" },
        { zone: "C", kitId: vocal.id, qty: 10, name: "Вокал" },
      ],
    });
    await makeQuote({
      id: "stb-stack",
      date: "11.06.2026",
      blocks: [
        { catalogItemId: mic, qty: 1, name: "Микрофон" },
        { catalogItemId: stand, qty: 2, name: "Стойка" },
        { catalogItemId: stand, qty: 1, name: "Стойка" },
        { catalogItemId: stand, qty: 0.5, name: "Стойка" },
      ],
    });
    await makeQuote({
      id: "stb-kit",
      date: "10.06.2026",
      durationDays: 2,
      zones: [
        { name: "K1", workingDayIndexes: [1] },
        { name: "K2", workingDayIndexes: [2] },
      ],
      blocks: [
        { zone: "K1", kitId: vocal.id, qty: 2, name: "Вокал" },
        { zone: "K2", catalogItemId: mic, qty: 1, name: "Микрофон" },
        { type: "KIT_HEADER", kitId: vocal.id, qty: 100, name: "Шапка" },
        { type: "NOTE", catalogItemId: mic, qty: 50, name: "Заметка" },
      ],
    });
    await makeQuote({
      id: "stb-all-days",
      date: "11.06.2026",
      durationDays: 2,
      lifecycle: "COMPLETED",
      zones: [{ name: "ALL", workingDayIndexes: [] }],
      blocks: [{ zone: "ALL", catalogItemId: mic, qty: 1, name: "Микрофон" }],
    });
    await makeQuote({
      id: "stb-cable",
      date: "12.06.2026",
      zones: [
        { name: "D", workingDayIndexes: [1] },
        { name: "E", workingDayIndexes: [1] },
      ],
      blocks: [
        { zone: "D", catalogItemId: cable, qty: 1, name: "Кабель" },
        { zone: "E", catalogItemId: cable, qty: 5, name: "Кабель" },
      ],
    });
    await makeQuote({
      id: "stb-exclude",
      date: "10.06.2026",
      blocks: [{ catalogItemId: mic, qty: 50, name: "Микрофон" }],
    });
    await makeQuote({
      id: "stb-draft",
      date: "10.06.2026",
      lifecycle: "CALCULATED",
      blocks: [{ catalogItemId: mic, qty: 9, name: "Микрофон" }],
    });
    await makeQuote({
      id: "stb-cancelled",
      date: "10.06.2026",
      lifecycle: "CANCELLED",
      blocks: [{ catalogItemId: mic, qty: 8, name: "Микрофон" }],
    });
    await makeQuote({
      id: "stb-no-date",
      date: "10.06.2026",
      eventDate: null,
      blocks: [{ catalogItemId: mic, qty: 6, name: "Микрофон" }],
    });
    await makeQuote({
      id: "stb-july",
      date: "01.07.2026",
      blocks: [{ catalogItemId: mic, qty: 5, name: "Микрофон" }],
    });
    await makeQuote({
      id: "stb-mount-only",
      date: "15.06.2026",
      mountDate: "12.06.2026",
      mountDurationDays: 1,
      blocks: [{ catalogItemId: mic, qty: 99, name: "Микрофон" }],
    });
    await makeQuote({
      id: "stb-outside-zone",
      date: "08.06.2026",
      durationDays: 3,
      zones: [{ name: "Z", workingDayIndexes: [1] }],
      blocks: [{ zone: "Z", catalogItemId: stand, qty: 2, name: "Стойка" }],
    });
    await makeQuote({
      id: "stb-other",
      date: "10.06.2026",
      blocks: [{ kitId: foreignKit.id, qty: 2, name: "Чужой" }],
    });
    await makeQuote({
      id: "stb-dead",
      date: "10.06.2026",
      blocks: [{ catalogItemId: dead, qty: 1, name: "Пустой" }],
    });
    await makeQuote({
      id: "stb-zoom",
      date: "10.06.2026",
      blocks: [{ catalogItemId: zoom, qty: 20, name: "Zoom" }],
    });
    await makeQuote({
      id: "stb-engineer",
      date: "10.06.2026",
      blocks: [{ catalogItemId: engineer, qty: 4, name: "Инженер" }],
    });

    async function rental(
      id: string,
      iso: string,
      lines: Array<{ catalogItemId: string; qty: number }>,
      opts?: { kind?: "RENTAL" | "TASK"; title?: string; withClient?: boolean },
    ) {
      const day = utcDay(iso);
      await db.prisma.calendarEntry.create({
        data: {
          id,
          kind: opts?.kind ?? "RENTAL",
          date: day,
          endDate: day,
          title: opts?.title ?? "",
          createdById: user.id,
          clientId: opts?.withClient ? client.id : null,
          lines: { create: lines },
        },
      });
    }

    await rental("stb-rent-mic", "2026-06-11", [{ catalogItemId: mic, qty: 2 }], {
      title: "Выдача миков",
      withClient: true,
    });
    await rental("stb-rent-stand", "2026-06-12", [{ catalogItemId: stand, qty: 3 }]);
    await rental("stb-rent-hold", "2026-06-10", [{ catalogItemId: mic, qty: 3 }], {
      title: "Удержание",
    });
    await rental("stb-rent-old", "2026-06-01", [{ catalogItemId: mic, qty: 9 }]);
    await rental(
      "stb-task",
      "2026-06-10",
      [{ catalogItemId: mic, qty: 9 }],
      { kind: "TASK", title: "Не аренда" },
    );

    // Конец окна — полночь последнего дня, день резерва считается в полдень,
    // поэтому последний календарный день в пик не входит. Окно на день длиннее,
    // чтобы 12.06 (день зоны B, аренда стоек, кабель) попал внутрь.
    const wide = {
      date: "10.06.2026",
      eventDate: mustDate("10.06.2026"),
      durationDays: 4,
    };
    const day12 = {
      date: "12.06.2026",
      eventDate: mustDate("12.06.2026"),
      durationDays: 2,
    };
    const viaMount = {
      date: "14.06.2026",
      eventDate: mustDate("14.06.2026"),
      durationDays: 1,
      mountDate: "12.06.2026",
      mountDurationDays: 1,
    };
    const blank = { date: "", eventDate: null, durationDays: 1 };
    const held = {
      excludeQuoteId: "stb-exclude",
      excludeRentalEntryId: "stb-rent-hold",
    };
    const ids = [mic, stand, cable, spare, dead, zoom, engineer, other, missing];

    async function assertSame(
      label: string,
      itemIds: string[],
      schedule: {
        date: string;
        eventDate: Date | null;
        durationDays: number;
        mountDate?: string;
        mountDurationDays?: number;
        demountDate?: string;
        demountDurationDays?: number;
      },
      opts?:
        | string
        | {
            excludeQuoteId?: string;
            excludeRentalEntryId?: string;
            ignoreOtherQuotes?: boolean;
          },
    ) {
      const many = await getAvailabilityMany(itemIds, schedule, opts);
      const ones = await Promise.all(
        itemIds.map((id) => getAvailability(id, schedule, opts)),
      );
      itemIds.forEach((id, index) => {
        assert.deepEqual(
          canon(many.get(id) ?? null),
          canon(ones[index] as Availability | null),
          `${label} ${id}`,
        );
      });
      return many;
    }

    const primary = await assertSame("окно 10–12, exclude", ids, wide, held);
    const micAv = primary.get(mic);
    assert.ok(micAv);
    // 10.06: зона A 3 + комплект 4 = 7
    // 11.06: стек 1 + прямой в комплекте 1 + все дни 1 + аренда 2 = 5
    // 12.06: зона B 4 + все дни 1 = 5
    // Пик 7, не сумма дней. Выключенная зона, шапка, заметка, черновик,
    // отмена, июль, монтаж без дня мероприятия и exclude не входят.
    assert.equal(micAv.reserved, 7);
    assert.equal(micAv.available, 3);
    assert.equal(micAv.unlimited, false);
    assert.equal(micAv.stockQty, 10);
    assert.equal(micAv.name, "Микрофон");
    assert.equal(micAv.reservations.length, 5);
    assert.deepEqual(dayTotals(micAv.reservations), {
      "2026-06-10": 7,
      "2026-06-11": 5,
      "2026-06-12": 5,
    });
    const zoneRow = micAv.reservations.find((row) => row.quoteId === "stb-zones");
    assert.equal(zoneRow?.qty, 4);
    assert.deepEqual(zoneRow?.dailyQty, {
      "2026-06-10": 3,
      "2026-06-12": 4,
    });
    const kitRow = micAv.reservations.find((row) => row.quoteId === "stb-kit");
    assert.equal(kitRow?.qty, 4);
    assert.deepEqual(kitRow?.dailyQty, {
      "2026-06-10": 4,
      "2026-06-11": 1,
    });
    const rentRow = micAv.reservations.find((row) => row.quoteId === "stb-rent-mic");
    assert.equal(rentRow?.source, "rental");
    assert.equal(rentRow?.proposalNumber, "Аренда");
    assert.equal(rentRow?.eventName, "Выдача миков");
    assert.equal(rentRow?.client, "Рок-н-ролл");
    assert.equal(rentRow?.lifecycle, "RENTAL");
    assert.equal(rentRow?.qty, 2);
    for (const absent of [
      "stb-exclude",
      "stb-rent-hold",
      "stb-mount-only",
      "stb-draft",
      "stb-cancelled",
      "stb-no-date",
      "stb-july",
      "stb-other",
      "stb-task",
      "stb-rent-old",
    ]) {
      assert.equal(
        micAv.reservations.some((row) => row.quoteId === absent),
        false,
        absent,
      );
    }

    const standAv = primary.get(stand);
    assert.ok(standAv);
    assert.equal(standAv.reserved, 3.5);
    assert.equal(standAv.available, 0.5);
    assert.deepEqual(dayTotals(standAv.reservations), {
      "2026-06-11": 3.5,
      "2026-06-12": 3,
    });

    const cableAv = primary.get(cable);
    assert.ok(cableAv);
    assert.equal(cableAv.reserved, 6);
    assert.equal(cableAv.available, 14);
    assert.deepEqual(dayTotals(cableAv.reservations), {
      "2026-06-10": 2,
      "2026-06-12": 6,
    });

    assert.equal(primary.get(spare)?.reserved, 0);
    assert.equal(primary.get(spare)?.available, 7);
    assert.deepEqual(primary.get(spare)?.reservations, []);

    const deadAv = primary.get(dead);
    assert.equal(deadAv?.unlimited, false);
    assert.equal(deadAv?.reserved, 1);
    assert.equal(deadAv?.available, 0);

    assert.equal(primary.get(other)?.reserved, 6);
    assert.equal(primary.get(other)?.available, 0);

    assert.equal(primary.get(zoom)?.unlimited, true);
    assert.equal(primary.get(zoom)?.reserved, 0);
    assert.equal(primary.get(zoom)?.available, 9999);
    assert.deepEqual(primary.get(zoom)?.reservations, []);

    assert.equal(primary.get(engineer)?.unlimited, false);
    assert.equal(primary.get(engineer)?.reserved, 0);
    assert.equal(primary.get(engineer)?.available, 3);
    assert.equal(primary.get(missing), null);

    const dup = await getAvailabilityMany([mic, mic, stand], wide, held);
    assert.equal(dup.size, 2);
    assert.equal(dup.get(mic)?.reserved, 7);

    const open = await assertSame("без exclude", ids, wide);
    assert.equal(open.get(mic)?.reserved, 60);
    assert.equal(open.get(mic)?.available, 0);
    assert.deepEqual(dayTotals(open.get(mic)!.reservations), {
      "2026-06-10": 60,
      "2026-06-11": 5,
      "2026-06-12": 5,
    });

    const quoteOnly = await assertSame("exclude сметы строкой", [mic], wide, "stb-exclude");
    assert.equal(quoteOnly.get(mic)?.reserved, 10);

    const project = await assertSame("ignoreOtherQuotes", ids, wide, {
      ignoreOtherQuotes: true,
    });
    assert.equal(project.get(mic)?.reserved, 3);
    assert.equal(project.get(mic)?.available, 7);
    assert.deepEqual(dayTotals(project.get(mic)!.reservations), {
      "2026-06-10": 3,
      "2026-06-11": 2,
    });
    assert.equal(project.get(stand)?.reserved, 3);
    assert.equal(project.get(cable)?.reserved, 0);
    assert.equal(project.get(other)?.reserved, 0);
    assert.equal(project.get(other)?.available, 5);
    assert.equal(project.get(dead)?.reserved, 0);
    assert.equal(project.get(zoom)?.available, 9999);
    assert.equal(
      project.get(mic)?.reservations.every((row) => row.source === "rental"),
      true,
    );

    const only12 = await assertSame("только 12.06", ids, day12);
    assert.equal(only12.get(mic)?.reserved, 5);
    assert.equal(only12.get(mic)?.available, 5);
    assert.equal(only12.get(stand)?.reserved, 3);
    assert.equal(only12.get(stand)?.available, 1);
    assert.equal(only12.get(cable)?.reserved, 6);
    assert.equal(only12.get(dead)?.reserved, 0);

    const mounted = await assertSame("окно через монтаж", ids, viaMount);
    assert.equal(mounted.get(mic)?.reserved, 5);
    assert.equal(
      mounted.get(mic)?.reservations.some((row) => row.quoteId === "stb-mount-only"),
      false,
    );
    assert.equal(mounted.get(stand)?.reserved, 3);
    assert.equal(mounted.get(cable)?.reserved, 6);

    const noDate = await assertSame("без даты", ids, blank);
    assert.equal(noDate.get(mic)?.reserved, 0);
    assert.equal(noDate.get(mic)?.available, 10);
    assert.deepEqual(noDate.get(mic)?.reservations, []);
    assert.equal(noDate.get(zoom)?.unlimited, true);

    const empty = await getAvailabilityMany([], wide, held);
    assert.equal(empty.size, 0);

    const issues = await validateQuoteStock(
      "stb-exclude",
      [
        { type: "ITEM", catalogItemId: mic, name: "Микрофон", qty: 10 },
        { type: "ITEM", catalogItemId: zoom, name: "Zoom", qty: 100 },
      ],
      wide,
    );
    assert.equal(issues.length, 1);
    assert.equal(issues[0]?.catalogItemId, mic);
    assert.equal(issues[0]?.needed, 10);
    assert.equal(issues[0]?.available, 0);
    assert.equal(issues[0]?.shortfall, 10);
    assert.equal(issues[0]?.stockQty, 10);

    const projectIssues = await validateQuoteStock(
      "stb-exclude",
      [{ type: "ITEM", catalogItemId: mic, name: "Микрофон", qty: 10 }],
      wide,
      null,
      { ignoreOtherQuotes: true },
    );
    assert.equal(projectIssues.length, 1);
    assert.equal(projectIssues[0]?.shortfall, 3);
    assert.equal(projectIssues[0]?.available, 7);
    assert.equal(projectIssues[0]?.needed, 10);

    const bulkCount = 30;
    const bulkIds = Array.from({ length: bulkCount }, (_, index) => `stb-bulk-${index}`);
    await db.prisma.catalogItem.createMany({
      data: bulkIds.map((id, index) => ({
        id,
        categoryId: category.id,
        name: `Пачка ${index}`,
        stockQty: 100,
        itemKind: "EQUIPMENT" as const,
      })),
    });
    const bulkKit = await db.prisma.kit.create({
      data: {
        id: "stb-kit-bulk",
        name: "Пачка",
        components: {
          create: bulkIds.map((id) => ({ catalogItemId: id, qty: 1 })),
        },
      },
    });
    for (let q = 0; q < 8; q += 1) {
      const quoteId = `stb-bulk-q-${q}`;
      await db.prisma.quote.create({
        data: {
          id: quoteId,
          ownerId: user.id,
          proposalNumber: quoteId,
          eventName: quoteId,
          date: "10.06.2026",
          eventDate: mustDate("10.06.2026"),
          durationDays: 1,
          lifecycle: "CONFIRMED",
        },
      });
      await db.prisma.quoteBlock.createMany({
        data: [
          {
            quoteId,
            type: "ITEM" as const,
            qty: 1,
            kitId: bulkKit.id,
            name: "Пачка",
          },
          ...bulkIds.map((id) => ({
            quoteId,
            type: "ITEM" as const,
            qty: 1,
            catalogItemId: id,
            name: id,
          })),
        ],
      });
    }
    for (let r = 0; r < 2; r += 1) {
      const day = utcDay("2026-06-10");
      await db.prisma.calendarEntry.create({
        data: {
          id: `stb-bulk-rent-${r}`,
          kind: "RENTAL",
          date: day,
          endDate: day,
          createdById: user.id,
          lines: {
            create: bulkIds.map((id) => ({ catalogItemId: id, qty: 1 })),
          },
        },
      });
    }

    // 8 смет × (прямой 1 + комплект 1) + 2 аренды = 18. Пик в один день.
    const bulk = await assertSame("пачка", bulkIds, wide);
    for (const id of bulkIds) {
      assert.equal(bulk.get(id)?.reserved, 18, id);
      assert.equal(bulk.get(id)?.available, 82, id);
    }

    const sample = bulkIds.slice(0, 5);
    await Promise.all(bulkIds.map((id) => getAvailability(id, wide)));
    await getAvailabilityMany(bulkIds, wide);
    proxy.reset();

    const legacyStarted = performance.now();
    const legacyRows = await Promise.all(
      bulkIds.map((id) => getAvailability(id, wide)),
    );
    const legacyMs = performance.now() - legacyStarted;
    const legacy = proxy.snapshot();
    proxy.reset();

    const batchStarted = performance.now();
    const batchRows = await getAvailabilityMany(bulkIds, wide);
    const batchMs = performance.now() - batchStarted;
    const batch = proxy.snapshot();
    proxy.reset();

    await getAvailabilityMany(sample, wide);
    proxy.reset();
    await getAvailabilityMany(sample, wide);
    const small = proxy.snapshot();
    proxy.reset();
    await getAvailabilityMany(bulkIds, wide);
    const again = proxy.snapshot();

    bulkIds.forEach((id, index) => {
      assert.deepEqual(
        canon(batchRows.get(id) ?? null),
        canon(legacyRows[index] as Availability | null),
        `bench ${id}`,
      );
    });

    console.log(
      `availability ${bulkIds.length} items: batch ${batch.exec} sql / ${batchMs.toFixed(0)} ms, per-item ${legacy.exec} sql / ${legacyMs.toFixed(0)} ms`,
    );
    console.log(
      `batch sql stable: 5 items ${small.exec}, ${bulkIds.length} items ${again.exec}`,
    );
    console.log("batch statements:");
    for (const [shape, count] of histogram(batch.queries).slice(0, 12)) {
      console.log(`  ${count}\t${shape}`);
    }
    console.log("per-item statement shapes:");
    for (const [shape, count] of histogram(legacy.queries).slice(0, 8)) {
      console.log(`  ${count}\t${shape}`);
    }

    assert.ok(
      legacy.exec > batch.exec * 4,
      `expected batched SQL to be much smaller: batch ${batch.exec}, per-item ${legacy.exec}`,
    );
    assert.ok(
      legacy.exec > bulkIds.length * 4,
      `per-item path counted only ${legacy.exec} statements`,
    );
    assert.equal(
      small.exec,
      again.exec,
      `SQL grew with the id list: 5 → ${small.exec}, ${bulkIds.length} → ${again.exec}`,
    );
  } finally {
    await prisma?.$disconnect().catch(() => {});
    await proxy.close();
    try {
      psql(`DROP DATABASE IF EXISTS ${SCRATCH_DB} WITH (FORCE)`);
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      console.error(redact(text));
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    const text = err instanceof Error ? err.stack || err.message : String(err);
    console.error(redact(text));
    process.exit(1);
  });
