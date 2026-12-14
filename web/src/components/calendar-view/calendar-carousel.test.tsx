import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { buildWeeks } from "@/lib/calendar-weeks";
import { CalendarFiltersBar, calendarFiltersBarStyle } from "./CalendarFiltersBar";
import { defaultFilters } from "./filters";
import { DENSITY_TIMETREE } from "./layout";
import { FilterChip } from "./FilterChip";
import { MonthCarousel } from "./MonthCarousel";
import { MonthWeeks } from "./MonthWeeks";

const layouts = buildWeeks(2026, 11).map((week) => ({ week, segs: [] }));
const pages = [
  { key: "2026-10", year: 2026, month: 10, layouts },
  { key: "2026-11", year: 2026, month: 11, layouts },
  { key: "2027-0", year: 2027, month: 0, layouts },
];

const carousel = renderToStaticMarkup(
  <MonthCarousel
    pages={pages}
    year={2026}
    month={11}
    swipeTx={18}
    swipeSettle={false}
  >
    {(page) => (
      <MonthWeeks
        layouts={page.layouts}
        month={page.month}
        density={DENSITY_TIMETREE}
        showingDesktop={false}
        todayKey="2026-12-15"
        selectedKey="2026-12-15"
        barFont={11}
        onDayClick={() => {}}
        onOpenItem={() => {}}
      />
    )}
  </MonthCarousel>,
);

const pageChunks = [...carousel.matchAll(/<div\b[^>]*\bcal-tt-swipe-page\b[^>]*>/g)].map(
  (match, index, all) => {
    const start = match.index ?? 0;
    const end = index + 1 < all.length ? (all[index + 1]!.index ?? carousel.length) : carousel.length;
    return carousel.slice(start, end);
  },
);

assert.equal(pageChunks.length, 3);
assert.match(pageChunks[0]!, /\binert\b/);
assert.match(pageChunks[0]!, /aria-hidden="true"/);
assert.match(pageChunks[0]!, /<button/);
assert.equal(/\binert\b/.test(pageChunks[1]!), false);
assert.equal(/aria-hidden/.test(pageChunks[1]!), false);
assert.equal(/tabindex="-1"/.test(pageChunks[1]!), false);
assert.match(pageChunks[1]!, /<button/);
assert.match(pageChunks[2]!, /\binert\b/);
assert.match(carousel, /class="cal-tt-swipe"/);
assert.equal(/\binert\b/.test(carousel.slice(0, carousel.indexOf("cal-tt-swipe-track"))), false);
assert.match(carousel, /translate3d\(calc\(-33\.333333% \+ 18px\), 0, 0\)/);

const dayButtons = (pageChunks[1]!.match(/<button/g) ?? []).length;
assert.equal(dayButtons, 35);
assert.equal((pageChunks[0]!.match(/<button/g) ?? []).length, dayButtons);

const compact = renderToStaticMarkup(
  <FilterChip
    label="Выходной"
    color="var(--cal-day-off)"
    active
    showLabel
    compact
    onToggle={() => {}}
  />,
);
assert.match(compact, />Выходной</);
assert.equal(compact.includes("size-7"), false);
assert.match(compact, /text-caption/);
assert.match(compact, /whitespace-nowrap/);
assert.match(compact, /text-\[var\(--muted\)\]/);

const filters = defaultFilters();
const mobile = renderToStaticMarkup(
  <CalendarFiltersBar
    showingDesktop={false}
    filters={{ ...filters, kinds: { ...filters.kinds, DAY_OFF: false } }}
    onToggleMine={() => {}}
    onCompanies={() => {}}
    onToggleKind={() => {}}
  />,
);
assert.match(mobile, />Аренда</);
assert.match(mobile, />Задача</);
assert.match(mobile, />Выходной</);
assert.match(mobile, /basis-full/);
assert.match(mobile, /flex-wrap/);
assert.match(mobile, /max-w-full/);
assert.match(mobile, /flex-wrap:wrap/);
assert.match(mobile, /overflow-x:clip/);
assert.match(mobile, /max-width:100%/);
assert.match(mobile, /cal-kind-sep[^"]*\bhidden\b/);
assert.match(mobile, /<button[^>]*>Свои<\/button>/);
assert.match(
  mobile.match(/<button[^>]*>Свои<\/button>/)?.[0] ?? "",
  /text-caption/,
);
assert.match(
  mobile,
  /<button[^>]*aria-pressed="false"[^>]*>[\s\S]*?Выходной<\/button>/,
);
assert.equal(mobile.includes("size-7"), false);
assert.deepEqual(calendarFiltersBarStyle(false), {
  flexWrap: "wrap",
  overflowX: "clip",
  maxWidth: "100%",
  minWidth: 0,
});

const desktop = renderToStaticMarkup(
  <CalendarFiltersBar
    showingDesktop
    filters={filters}
    onToggleMine={() => {}}
    onCompanies={() => {}}
    onToggleKind={() => {}}
  />,
);
assert.match(desktop, />Аренда</);
assert.match(desktop, />Задача</);
assert.match(desktop, />Выходной</);
assert.equal(desktop.includes("overflow-x:clip"), false);
assert.equal(desktop.includes("px-0.5"), false);
assert.equal(/cal-kind-sep[^"]*\bhidden\b/.test(desktop), false);
assert.equal(calendarFiltersBarStyle(true), undefined);

console.log("calendar-carousel.test.tsx ok");
