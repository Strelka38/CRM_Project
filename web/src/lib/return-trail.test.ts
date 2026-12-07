import assert from "node:assert/strict";
import {
  reduceTrail,
  resolveReturnTarget,
  returnHrefFor,
  returnLabel,
  screenId,
  type TrailFrame,
} from "./return-trail";

function visit(hrefs: string[]): TrailFrame[] {
  let frames: readonly TrailFrame[] = [];
  let pending: string | null = null;
  for (const href of hrefs) {
    const next = reduceTrail(frames, href, { historyMove: false, pendingReturnId: pending });
    frames = next.frames;
    pending = next.pendingReturnId;
  }
  return [...frames];
}

function goBack(frames: readonly TrailFrame[], canonical: string) {
  const armed = returnHrefFor(frames, canonical);
  const next = reduceTrail(frames, armed.href, {
    historyMove: false,
    pendingReturnId: armed.pendingReturnId,
  });
  return { href: armed.href, frames: [...next.frames] };
}

assert.equal(screenId("/quotes/abc?tab=team"), "quote:abc");
assert.equal(screenId("/quotes/abc/spec"), "quote-spec:abc");
assert.equal(screenId("/quotes"), "path:/quotes");
assert.equal(screenId("/users/activity"), "path:/users/activity");
assert.equal(screenId("/calculations/abc?tab=staff#event-staff"), "calculations:abc");
assert.equal(screenId("//evil.example"), null);
assert.equal(screenId("https://evil.example/quotes"), null);
assert.equal(screenId("/login"), null);

assert.equal(returnLabel("/calendar"), "Календарь");
assert.equal(returnLabel("/payouts?tab=events&ym=2026-03"), "Оплаты");
assert.equal(returnLabel("/calculations/q1"), "Калькуляция");
assert.equal(returnLabel("/calculations"), "Калькуляции");
assert.equal(returnLabel("/quotes/q1"), "Смета");
assert.equal(returnLabel("/clients/c1"), "Клиент");
assert.equal(returnLabel("/equipment/item"), "Склад");
assert.equal(returnLabel("/statistics"), "Статистика");

const fromCalendar = visit(["/calendar", "/quotes/907?tab=main"]);
assert.deepEqual(
  fromCalendar.map((frame) => frame.href),
  ["/calendar", "/quotes/907?tab=main"],
);
assert.deepEqual(goBack(fromCalendar, "/quotes"), {
  href: "/calendar",
  frames: [{ id: "path:/calendar", href: "/calendar" }],
});
assert.equal(
  resolveReturnTarget(fromCalendar, { href: "/quotes", label: "Сметы" }).label,
  "Календарь",
);

const tabChange = visit(["/calendar", "/quotes/907", "/quotes/907?tab=team"]);
assert.equal(tabChange.length, 2);
assert.equal(tabChange[1].href, "/quotes/907?tab=team");
assert.equal(goBack(tabChange, "/quotes").href, "/calendar");

const quoteToCalc = visit([
  "/calendar",
  "/quotes/907?tab=main",
  "/calculations/907?tab=staff",
]);
assert.equal(goBack(quoteToCalc, "/calculations").href, "/quotes/907?tab=main");
assert.deepEqual(
  goBack(quoteToCalc, "/calculations").frames.map((frame) => frame.id),
  ["path:/calendar", "quote:907"],
);
const backOnQuote = goBack(goBack(quoteToCalc, "/calculations").frames, "/quotes");
assert.equal(backOnQuote.href, "/calendar");

const reopened = visit(["/calendar", "/quotes/907", "/payouts?tab=events", "/quotes/907"]);
assert.equal(reopened.length, 4);
assert.equal(goBack(reopened, "/quotes").href, "/payouts?tab=events");
assert.equal(
  resolveReturnTarget(reopened, { href: "/quotes", label: "Сметы" }).label,
  "Оплаты",
);

const fromList = visit(["/quotes?mine=1", "/quotes/907"]);
const listTarget = resolveReturnTarget(fromList, { href: "/quotes", label: "Мероприятия" });
assert.equal(listTarget.label, "Мероприятия");
assert.equal(listTarget.href, "/quotes?mine=1");
assert.equal(goBack(fromList, "/quotes").href, "/quotes?mine=1");

const direct = visit(["/quotes/907"]);
assert.deepEqual(goBack(direct, "/quotes"), {
  href: "/quotes",
  frames: [{ id: "path:/quotes", href: "/quotes" }],
});

const specRedirect = visit(["/statistics", "/quotes/907/spec", "/quotes/907?tab=spec"]);
assert.deepEqual(
  specRedirect.map((frame) => frame.id),
  ["path:/statistics", "quote:907"],
);
assert.equal(goBack(specRedirect, "/quotes").href, "/statistics");

const specFromQuote = visit(["/quotes/907?tab=main", "/quotes/907/spec"]);
assert.equal(specFromQuote.length, 2);
assert.equal(goBack(specFromQuote, "/quotes").href, "/quotes/907?tab=main");
assert.equal(
  resolveReturnTarget(specFromQuote, { href: "/quotes", label: "Мероприятия" }).label,
  "Смета",
);

const historyFrames: readonly TrailFrame[] = visit([
  "/calendar",
  "/quotes/907",
  "/calculations/907",
]);
const history = reduceTrail(historyFrames, "/quotes/907?tab=main", {
  historyMove: true,
  pendingReturnId: null,
});
assert.deepEqual(
  history.frames.map((frame) => frame.href),
  ["/calendar", "/quotes/907?tab=main"],
);

const unsafe = reduceTrail(visit(["/calendar"]), "https://evil.example", {
  historyMove: false,
  pendingReturnId: null,
});
assert.equal(unsafe.frames.length, 1);
assert.equal(unsafe.frames[0].href, "/calendar");

let capped: readonly TrailFrame[] = [];
for (let i = 0; i < 45; i++) {
  const next = reduceTrail(capped, i % 2 === 0 ? `/clients/c${i}` : `/venues/v${i}`, {
    historyMove: false,
    pendingReturnId: null,
  });
  capped = next.frames;
}
assert.equal(capped.length, 40);
