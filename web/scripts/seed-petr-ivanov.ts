/**
 * Тестовые мероприятия в табель Петрова Ивана Сергеевича.
 * Повторный запуск заменяет предыдущий набор (номера PI-*).
 *
 *   npx tsx --env-file=.env scripts/seed-petr-ivanov.ts
 */
import {
  AssignmentKind,
  CalendarEntryKind,
  CatalogOwner,
  PayMode,
  PrismaClient,
  QuoteLifecycle,
  Role,
} from "@prisma/client";

const prisma = new PrismaClient();

const EMAIL = "employee@local.test";
const PREFIX = "PI-";

type Spec = "sound" | "light";

type EventSeed = {
  num: string;
  name: string;
  client: string;
  place: string;
  /** ДД.ММ.ГГГГ */
  date: string;
  days?: number;
  time?: string;
  lifecycle: QuoteLifecycle;
  spec: Spec;
  payMode?: PayMode;
  hours?: number;
  bonus?: number;
  note?: string;
  brief: string;
  /** Вторая строка — монтажник, отдельно от смены. */
  mount?: boolean;
  montage?: number;
};

const EVENTS: EventSeed[] = [
  {
    num: "01",
    name: "Форум «Байкал. Энергия»",
    client: "Сибэкспоцентр",
    place: "Сибэкспоцентр",
    date: "03.10.2026",
    time: "09:00",
    lifecycle: QuoteLifecycle.COMPLETED,
    spec: "sound",
    brief: "Пленарка и две секции. Пульт у сцены, радиомикрофоны на президиум.",
  },
  {
    num: "02",
    name: "Свадьба в Marriott",
    client: "Иванова Анна",
    place: "Irkutsk City Center",
    date: "10.10.2026",
    days: 2,
    time: "15:00",
    lifecycle: QuoteLifecycle.COMPLETED,
    spec: "sound",
    bonus: 3000,
    brief: "Церемония в субботу, банкет до часу. Плейлист у распорядителя.",
  },
  {
    num: "03",
    name: "Концерт в ДК Горького",
    client: "ДК им. Горького",
    place: "ДК им. Горького",
    date: "18.10.2026",
    time: "18:00",
    lifecycle: QuoteLifecycle.COMPLETED,
    spec: "light",
    brief: "Свет на сборный концерт. Репетиция с 14:00.",
  },
  {
    num: "04",
    name: "Корпоратив Сбера",
    client: "Сбер, Тербанк",
    place: "СберБанк",
    date: "25.10.2026",
    time: "17:00",
    lifecycle: QuoteLifecycle.COMPLETED,
    spec: "sound",
    payMode: PayMode.HOURLY,
    hours: 6,
    brief: "Камерный зал, ведущий и фоновая музыка. Почасовая смена.",
  },
  {
    num: "05",
    name: "Хэллоуин в «Панораме»",
    client: "Ресторан «Панорама»",
    place: "Ресторан «Панорама»",
    date: "31.10.2026",
    time: "20:00",
    lifecycle: QuoteLifecycle.COMPLETED,
    spec: "sound",
    mount: true,
    montage: 4000,
    brief: "Диджейский сет. Иван ещё и собирал свет до гостей.",
  },
  {
    num: "06",
    name: "День народного единства",
    client: "Иркутский областной дом народного творчества",
    place: "ИрНИТУ",
    date: "04.11.2026",
    time: "12:00",
    lifecycle: QuoteLifecycle.COMPLETED,
    spec: "light",
    brief: "Уличная сцена, свет до темноты.",
  },
  {
    num: "07",
    name: "Закрытый показ в Тальцах",
    client: "Музей «Тальцы»",
    place: "Тальцы",
    date: "08.11.2026",
    time: "11:00",
    lifecycle: QuoteLifecycle.COMPLETED,
    spec: "sound",
    brief: "Выезд. Генератор на площадке, саундчек короткий.",
  },
  {
    num: "08",
    name: "Презентация ВТБ",
    client: "ВТБ",
    place: "Irkutsk City Center",
    date: "12.11.2026",
    time: "10:00",
    lifecycle: QuoteLifecycle.COMPLETED,
    spec: "sound",
    note: "Премия за ранний выезд",
    bonus: 2000,
    brief: "Зал Marriott, два спикера, кликер и запасной ноут.",
  },
  {
    num: "09",
    name: "Репетиция на Байкал Арене",
    client: "Байкал Арена",
    place: "Байкал Арена",
    date: "16.11.2026",
    time: "14:00",
    lifecycle: QuoteLifecycle.CONFIRMED,
    spec: "sound",
    brief: "Вчерашняя репетиция. В табеле должна быть в «ближайших».",
  },
  {
    num: "10",
    name: "День города — дневной блок",
    client: "Администрация Иркутска",
    place: "Площадь у музыкального театра",
    date: "17.11.2026",
    time: "12:00",
    lifecycle: QuoteLifecycle.CONFIRMED,
    spec: "sound",
    brief: "Сегодня, день. Нарочно пересекается с вечерним блоком.",
  },
  {
    num: "11",
    name: "День города — вечерний блок",
    client: "Администрация Иркутска",
    place: "Площадь у музыкального театра",
    date: "17.11.2026",
    time: "18:00",
    lifecycle: QuoteLifecycle.CONFIRMED,
    spec: "light",
    brief: "Сегодня, вечер. Конфликт с дневным блоком — для проверки занятости.",
  },
  {
    num: "12",
    name: "Корпоратив ИркАЗа",
    client: "ИркАЗ",
    place: "Сибэкспоцентр",
    date: "18.11.2026",
    time: "18:00",
    lifecycle: QuoteLifecycle.CONFIRMED,
    spec: "sound",
    mount: true,
    montage: 6500,
    brief: "Завтра. Смена звука и монтаж сцены с утра.",
  },
  {
    num: "13",
    name: "Фестиваль «Олхинские зори»",
    client: "Олха",
    place: "Олха, главная поляна",
    date: "19.11.2026",
    days: 3,
    time: "11:00",
    lifecycle: QuoteLifecycle.CONFIRMED,
    spec: "sound",
    bonus: 5000,
    brief: "Три дня, с 19 по 21 ноября. Жильё на базе.",
  },
  {
    num: "14",
    name: "Трансляция, зал Сбера",
    client: "Сбер, Тербанк",
    place: "СберБанк",
    date: "22.11.2026",
    time: "09:30",
    lifecycle: QuoteLifecycle.CONFIRMED,
    spec: "light",
    payMode: PayMode.HOURLY,
    hours: 5,
    brief: "Короткая трансляция, почасовая.",
  },
  {
    num: "15",
    name: "Банкет в «Панораме»",
    client: "Ресторан «Панорама»",
    place: "Ресторан «Панорама»",
    date: "23.11.2026",
    time: "19:00",
    lifecycle: QuoteLifecycle.CONFIRMED,
    spec: "sound",
    brief: "Попадает на выходной Ивана — для проверки конфликта с выходным.",
  },
  {
    num: "16",
    name: "Конференция «Инвестируй в Приангарье»",
    client: "Правительство Иркутской области",
    place: "Сибэкспоцентр",
    date: "25.11.2026",
    days: 2,
    time: "09:00",
    lifecycle: QuoteLifecycle.CONFIRMED,
    spec: "sound",
    brief: "Два дня, 25–26 ноября. Президиум и кулуары.",
  },
  {
    num: "17",
    name: "Новогодний ролик",
    client: "НЕС",
    place: "Irkutsk City Center",
    date: "28.11.2026",
    time: "10:00",
    lifecycle: QuoteLifecycle.CONFIRMED,
    spec: "light",
    brief: "Съёмочный день, свет в конференц-зале.",
  },
  {
    num: "18",
    name: "Корпоратив Газпрома",
    client: "Газпром добыча Иркутск",
    place: "Байкал Арена",
    date: "02.12.2026",
    time: "17:00",
    lifecycle: QuoteLifecycle.CONFIRMED,
    spec: "sound",
    bonus: 4000,
    brief: "Большой зал. Саундчек в 14:00.",
  },
  {
    num: "19",
    name: "Детский утренник",
    client: "ДК им. Горького",
    place: "ДК им. Горького",
    date: "06.12.2026",
    time: "11:00",
    lifecycle: QuoteLifecycle.CONFIRMED,
    spec: "light",
    brief: "Две смены детей, свет без дыма.",
  },
  {
    num: "20",
    name: "Форум «Зимний Байкал»",
    client: "Сибэкспоцентр",
    place: "Сибэкспоцентр",
    date: "12.12.2026",
    days: 2,
    time: "09:00",
    lifecycle: QuoteLifecycle.CONFIRMED,
    spec: "sound",
    mount: true,
    montage: 8000,
    brief: "12–13 декабря. Звук и монтаж экрана.",
  },
  {
    num: "21",
    name: "Новогодний корпоратив Marriott",
    client: "ВТБ",
    place: "Irkutsk City Center",
    date: "19.12.2026",
    time: "18:00",
    lifecycle: QuoteLifecycle.CONFIRMED,
    spec: "sound",
    brief: "Ведущий, группа, диджей. До двух ночи.",
  },
  {
    num: "22",
    name: "Новогодняя ночь",
    client: "Администрация Иркутска",
    place: "Байкал Арена",
    date: "31.12.2026",
    time: "20:00",
    lifecycle: QuoteLifecycle.CONFIRMED,
    spec: "sound",
    bonus: 10000,
    mount: true,
    montage: 12000,
    brief: "Новый год. Смена звука и монтаж с 14:00.",
  },
  {
    num: "23",
    name: "Черновик: юбилей 50 лет",
    client: "Частный заказ",
    place: "Ресторан «Панорама»",
    date: "20.11.2026",
    time: "18:00",
    lifecycle: QuoteLifecycle.CALCULATED,
    spec: "sound",
    brief: "Ещё не подтверждено. В табеле есть, в статистике склада нет.",
  },
  {
    num: "24",
    name: "Черновик: каток",
    client: "Ледовый дворец",
    place: "Ледовый дворец",
    date: "04.12.2026",
    time: "16:00",
    lifecycle: QuoteLifecycle.CALCULATED,
    spec: "light",
    brief: "Черновик на декабрь.",
  },
  {
    num: "25",
    name: "Отменённый дубль ИркАЗа",
    client: "ИркАЗ",
    place: "Сибэкспоцентр",
    date: "18.11.2026",
    time: "18:00",
    lifecycle: QuoteLifecycle.CANCELLED,
    spec: "sound",
    brief: "Отмена. В табель и ростер попадать не должен.",
  },
];

function eventDateAtNoon(ru: string): Date {
  const [d, m, y] = ru.split(".").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

function utcDay(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

async function main() {
  const manager = await prisma.user.findFirst({
    where: { role: { in: [Role.ADMIN, Role.MANAGER] }, active: true },
    orderBy: { createdAt: "asc" },
  });
  if (!manager) throw new Error("Нет активного менеджера — некому владеть сметами");

  const sound = await prisma.specialty.findUnique({
    where: { name: "Звукооператор" },
  });
  const light = await prisma.specialty.findUnique({
    where: { name: "Техник по свету" },
  });
  if (!sound || !light) {
    throw new Error("Нет специальностей «Звукооператор» или «Техник по свету»");
  }

  const employee = await prisma.user.findUnique({ where: { email: EMAIL } });
  if (!employee || employee.name !== "Петров Иван Сергеевич") {
    throw new Error(
      `Нет сотрудника Петров Иван Сергеевич (${EMAIL}) — табель некому наполнить`,
    );
  }

  const old = await prisma.quote.findMany({
    where: { proposalNumber: { startsWith: PREFIX } },
    select: { id: true },
  });
  if (old.length) {
    await prisma.quote.deleteMany({
      where: { id: { in: old.map((q) => q.id) } },
    });
  }

  await prisma.calendarEntry.deleteMany({
    where: { title: { startsWith: "ПИ: " } },
  });

  const specId: Record<Spec, string> = { sound: sound.id, light: light.id };

  for (const ev of EVENTS) {
    const quote = await prisma.quote.create({
      data: {
        proposalNumber: `${PREFIX}${ev.num}`,
        eventName: ev.name,
        client: ev.client,
        place: ev.place,
        date: ev.date,
        eventDate: eventDateAtNoon(ev.date),
        time: ev.time ?? "12:00",
        durationDays: ev.days ?? 1,
        lifecycle: ev.lifecycle,
        managerName: manager.name,
        ownerId: manager.id,
        calendarOwners: [CatalogOwner.SHOW_MASTER],
        brief: ev.brief,
        cashless: true,
      },
    });

    await prisma.quoteAssignment.create({
      data: {
        quoteId: quote.id,
        userId: employee.id,
        specialtyId: specId[ev.spec],
        payMode: ev.payMode ?? PayMode.SHIFT,
        hours: ev.payMode === PayMode.HOURLY ? (ev.hours ?? 8) : null,
        bonus: ev.bonus ?? 0,
        employeeNote: ev.note ?? "",
        kind: AssignmentKind.EVENT,
      },
    });

    if (ev.mount) {
      await prisma.quoteAssignment.create({
        data: {
          quoteId: quote.id,
          userId: employee.id,
          specialtyId: specId[ev.spec],
          payMode: PayMode.SHIFT,
          kind: AssignmentKind.MOUNT,
          onMount: true,
          onDemount: true,
          montageAmount: ev.montage ?? 0,
        },
      });
    }

    console.log(
      `${PREFIX}${ev.num}  ${ev.date}  ${ev.lifecycle.padEnd(10)}  ${ev.name}`,
    );
  }

  const tasks: Array<{
    title: string;
    date: string;
    end: string;
    days: number;
    note: string;
    kind: CalendarEntryKind;
    payout?: number;
    done?: boolean;
  }> = [
    {
      title: "ПИ: Разобрать склад после Тальцов",
      date: "2026-11-14",
      end: "2026-11-14",
      days: 1,
      note: "Кейсы на верхнюю полку, кабели смотать.",
      kind: CalendarEntryKind.TASK,
      payout: 2500,
      done: true,
    },
    {
      title: "ПИ: Подготовить пульты к ИркАЗу",
      date: "2026-11-18",
      end: "2026-11-18",
      days: 1,
      note: "Yamaha и запасные радиомикрофоны.",
      kind: CalendarEntryKind.TASK,
      payout: 2000,
    },
    {
      title: "ПИ: Забрать кейсы с Олхи",
      date: "2026-11-21",
      end: "2026-11-21",
      days: 1,
      note: "После фестиваля, машина со склада в 10:00.",
      kind: CalendarEntryKind.TASK,
      payout: 3000,
    },
    {
      title: "ПИ: Сдать отчёт по ноябрьским сменам",
      date: "2026-11-27",
      end: "2026-11-27",
      days: 1,
      note: "Коротко: что ставили и что чинить.",
      kind: CalendarEntryKind.TASK,
    },
    {
      title: "ПИ: Выходной",
      date: "2026-11-23",
      end: "2026-11-24",
      days: 2,
      note: "Пересекается с банкетом в «Панораме» 23.11.",
      kind: CalendarEntryKind.DAY_OFF,
    },
  ];

  for (const task of tasks) {
    await prisma.calendarEntry.create({
      data: {
        kind: task.kind,
        date: utcDay(task.date),
        endDate: utcDay(task.end),
        durationDays: task.days,
        title: task.title,
        note: task.note,
        createdById: manager.id,
        completedAt: task.done ? new Date("2026-11-14T12:00:00+08:00") : null,
        completedById: task.done ? employee.id : null,
        assignees: {
          create: [
            {
              userId: employee.id,
              payoutAmount: task.payout ?? 0,
            },
          ],
        },
      },
    });
    console.log(`${task.kind.padEnd(8)}  ${task.date}  ${task.title}`);
  }

  console.log(`\nТабель: ${employee.name} (${EMAIL})`);
  console.log(`Смет: ${EVENTS.length}, календарных записей: ${tasks.length}`);
  console.log(`Владелец смет: ${manager.name}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
