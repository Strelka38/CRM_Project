"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CalendarDashboard,
  CalendarDashToggle,
} from "@/components/CalendarDashboard";
import {
  CalendarCreateMenu,
  type CalendarCreateAction,
} from "@/components/CalendarCreateMenu";
import {
  CalendarEntryFormModal,
  type CalendarEntryKind,
} from "@/components/CalendarEntryFormModal";
import { CalendarEntryModal } from "@/components/CalendarEntryModal";
import { useLayoutDensity } from "@/components/LayoutDensityProvider";
import { OwnerTagsPicker } from "@/components/OwnerTagsPicker";
import { ProjectModal } from "@/components/ProjectModal";
import { Button, SideDrawer, useNotify } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ENTRY_KIND_COLORS } from "@/lib/calendar-entries";
import { addDays, formatDateKey, startOfDay } from "@/lib/dates";
import { buildWeeks } from "@/lib/calendar-weeks";
import { usePermissions } from "@/components/PermissionProvider";
import { canOpenCalendarCreateMenu } from "@/lib/roles";
import {
  CATALOG_OWNER_VALUES,
  type CatalogOwnerValue,
} from "@/lib/catalog-owner";
import {
  persistCalendarView,
  readStoredCalendarView,
} from "@/lib/view-position";
import { CalendarMonthYearJump } from "./calendar-view/CalendarMonthYearJump";
import { DayAgenda } from "./calendar-view/DayAgenda";
import { FilterChip } from "./calendar-view/FilterChip";
import { MonthWeeks } from "./calendar-view/MonthWeeks";
import {
  KIND_FILTERS,
  KIND_FILTER_LABELS,
  defaultFilters,
  persistFilters,
  readStoredFilters,
  type CalendarFilters,
} from "./calendar-view/filters";
import { buildCalendarItems } from "./calendar-view/items";
import {
  DENSITY_TIMETREE,
  DENSITY_TIMETREE_DESKTOP,
  itemsOnDay,
  segmentsForWeek,
} from "./calendar-view/layout";
import type {
  CalItem,
  CalendarDensity,
  CalendarEntryRow,
  CreateMenuState,
  FormState,
  Quote,
} from "./calendar-view/types";
import { useHydrated } from "./calendar-view/useHydrated";
import { useLaneFit } from "./calendar-view/useLaneFit";
import { useMonthSwipe } from "./calendar-view/useMonthSwipe";

export function CalendarView() {
  const router = useRouter();
  const notify = useNotify();
  const searchParams = useSearchParams();
  const { data: session } = useSession();
  const role = session?.user?.role;
  const { overrides } = usePermissions();
  const canCreate = canOpenCalendarCreateMenu(role, overrides);
  const { showingDesktop } = useLayoutDensity();
  const weeksRef = useRef<HTMLDivElement>(null);
  const hydrated = useHydrated();

  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [viewReady, setViewReady] = useState(false);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [entries, setEntries] = useState<CalendarEntryRow[]>([]);
  const [openQuoteId, setOpenQuoteId] = useState<string | null>(null);
  const [openEntryId, setOpenEntryId] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState(() => startOfDay(new Date()));
  const [dayPanelOpen, setDayPanelOpen] = useState(false);
  const [peekReturnToDay, setPeekReturnToDay] = useState(false);
  const [createMenu, setCreateMenu] = useState<CreateMenuState | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [creatingProject, setCreatingProject] = useState(false);
  const [filters, setFilters] = useState<CalendarFilters>(() => defaultFilters());
  const [dashOpen, setDashOpen] = useState(true);
  const [dashMotion, setDashMotion] = useState(false);
  const [dashAlerts, setDashAlerts] = useState(false);

  // Сохранённый вид — только на клиенте, после гидрации.
  if (hydrated && !viewReady) {
    try {
      setFilters(readStoredFilters());
      setDashOpen(localStorage.getItem("calendar.dashCollapsed") !== "1");
      const stored = readStoredCalendarView();
      if (stored) {
        setCursor(stored.cursor);
        setSelectedDay(stored.selectedDay);
      }
    } catch {
      /* ignore */
    }
    setViewReady(true);
  }

  useEffect(() => {
    if (!viewReady) return;
    persistCalendarView({ cursor, selectedDay });
  }, [viewReady, cursor, selectedDay]);

  function toggleMine() {
    setFilters((prev) => {
      const next = { ...prev, mine: !prev.mine };
      persistFilters(next);
      return next;
    });
  }

  function toggleKind(kind: CalendarEntryKind) {
    setFilters((prev) => {
      const next = {
        ...prev,
        kinds: { ...prev.kinds, [kind]: !prev.kinds[kind] },
      };
      persistFilters(next);
      return next;
    });
  }

  function setCompanies(owners: CatalogOwnerValue[]) {
    setFilters((prev) => {
      const companies = { ...prev.companies };
      for (const value of CATALOG_OWNER_VALUES) {
        companies[value] = owners.includes(value);
      }
      const next = { ...prev, companies };
      persistFilters(next);
      return next;
    });
  }

  function toggleDash() {
    setDashMotion(true);
    setDashOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("calendar.dashCollapsed", next ? "0" : "1");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  const from = formatDateKey(
    addDays(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1), -7),
  );
  const to = formatDateKey(
    addDays(new Date(cursor.getFullYear(), cursor.getMonth() + 2, 0), 7),
  );

  function reload() {
    void fetch(`/api/quotes?calendar=1&from=${from}&to=${to}`).then(
      async (r) => {
        const data: unknown = await r.json().catch(() => []);
        setQuotes(Array.isArray(data) ? data : []);
      },
    );
    void fetch(`/api/calendar/entries?from=${from}&to=${to}`).then(
      async (r) => {
        const data: unknown = await r.json().catch(() => []);
        setEntries(Array.isArray(data) ? data : []);
      },
    );
  }

  const [seenSearchParams, setSeenSearchParams] =
    useState<typeof searchParams | null>(null);
  if (hydrated && seenSearchParams !== searchParams) {
    setSeenSearchParams(searchParams);
    const quoteFromUrl = searchParams.get("quote");
    if (quoteFromUrl) setOpenQuoteId(quoteFromUrl);
    const entryFromUrl = searchParams.get("entry");
    if (entryFromUrl) setOpenEntryId(entryFromUrl);
  }

  useEffect(() => {
    function openCreateFromChrome() {
      if (!canCreate) return;
      const cx =
        typeof window !== "undefined" ? Math.round(window.innerWidth / 2) : 160;
      const cy =
        typeof window !== "undefined"
          ? Math.round(window.innerHeight * 0.35)
          : 200;
      setCreateMenu({
        date: startOfDay(new Date()),
        x: cx,
        y: cy,
      });
      if (searchParams.get("create")) {
        router.replace("/calendar", { scroll: false });
      }
    }

    if (searchParams.get("create") === "1") {
      openCreateFromChrome();
    }

    function onChromeCreate() {
      openCreateFromChrome();
    }
    window.addEventListener("crm:calendar-create", onChromeCreate);
    return () => {
      window.removeEventListener("crm:calendar-create", onChromeCreate);
    };
  }, [searchParams, canCreate, router]);

  useEffect(() => {
    if (!viewReady) return;
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload when month window changes
  }, [from, to, viewReady]);

  useEffect(() => {
    document.documentElement.classList.add("cal-lock-x");
    return () => document.documentElement.classList.remove("cal-lock-x");
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (form || createMenu) return;
      if (openQuoteId || openEntryId) {
        closeEventPeek();
        return;
      }
      if (dayPanelOpen) closePeek();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // closePeek/closeEventPeek close over current flags
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, createMenu, openQuoteId, openEntryId, dayPanelOpen, peekReturnToDay, searchParams, router]);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();

  const items = useMemo(
    () => buildCalendarItems(quotes, entries, filters, session?.user?.id),
    [quotes, entries, filters, session?.user?.id],
  );

  const pages = useMemo(() => {
    return [-1, 0, 1].map((delta) => {
      const d = new Date(year, month + delta, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      const monthWeeks = buildWeeks(y, m);
      return {
        key: `${y}-${m}`,
        year: y,
        month: m,
        layouts: monthWeeks.map((week) => ({
          week,
          segs: segmentsForWeek(week, items),
        })),
      };
    });
  }, [year, month, items]);

  const todayKey = formatDateKey(new Date());
  const selectedKey = formatDateKey(selectedDay);
  const selectedItems = useMemo(
    () => itemsOnDay(items, selectedDay),
    [items, selectedDay],
  );

  function jumpTo(nextYear: number, nextMonth: number) {
    const next = new Date(nextYear, nextMonth, 1);
    setCursor(next);
    const t = startOfDay(new Date());
    if (
      t.getFullYear() === next.getFullYear() &&
      t.getMonth() === next.getMonth()
    ) {
      setSelectedDay(t);
    } else {
      setSelectedDay(next);
    }
  }

  function shiftMonth(delta: number) {
    jumpTo(year, month + delta);
  }

  function shiftSelectedDay(delta: -1 | 1) {
    const next = addDays(selectedDay, delta);
    setSelectedDay(next);
    if (
      next.getFullYear() !== cursor.getFullYear() ||
      next.getMonth() !== cursor.getMonth()
    ) {
      setCursor(new Date(next.getFullYear(), next.getMonth(), 1));
    }
  }

  function goToday() {
    const t = startOfDay(new Date());
    setCursor(new Date(t.getFullYear(), t.getMonth(), 1));
    setSelectedDay(t);
    setOpenQuoteId(null);
    setOpenEntryId(null);
    setPeekReturnToDay(true);
    setDayPanelOpen(true);
  }

  function closePeek() {
    setDayPanelOpen(false);
    setOpenQuoteId(null);
    setOpenEntryId(null);
    setPeekReturnToDay(false);
    if (searchParams.get("quote") || searchParams.get("entry")) {
      router.replace("/calendar", { scroll: false });
    }
  }

  function closeEventPeek() {
    setOpenQuoteId(null);
    setOpenEntryId(null);
    if (searchParams.get("quote") || searchParams.get("entry")) {
      router.replace("/calendar", { scroll: false });
    }
    if (peekReturnToDay) setDayPanelOpen(true);
    else setDayPanelOpen(false);
  }

  function openItem(item: CalItem, fromDayList = false) {
    setCreateMenu(null);
    setPeekReturnToDay(fromDayList);
    if (item.type === "quote") {
      setOpenEntryId(null);
      setOpenQuoteId(item.id);
    } else {
      setOpenQuoteId(null);
      setOpenEntryId(item.id);
    }
  }

  function onDayClick(day: Date) {
    const start = startOfDay(day);
    setSelectedDay(start);
    setCreateMenu(null);
    setOpenQuoteId(null);
    setOpenEntryId(null);
    setPeekReturnToDay(true);
    setDayPanelOpen(true);
  }

  function openCreate(e: MouseEvent<HTMLButtonElement>, date = selectedDay) {
    if (!canCreate) return;
    setCreateMenu({
      date: startOfDay(date),
      x: e.clientX,
      y: e.clientY,
    });
  }

  async function createProject(date?: Date | null) {
    setCreatingProject(true);
    try {
      const res = await fetch("/api/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(date ? { date: formatDateKey(date) } : {}),
      });
      const data = (await res.json().catch(() => null)) as {
        id?: string;
        error?: string;
      } | null;
      if (!res.ok || !data?.id) {
        notify({
          title:
            typeof data?.error === "string"
              ? data.error
              : "Не удалось создать проект",
          tone: "danger",
        });
        return;
      }
      router.push(`/quotes/${data.id}?tab=main`);
    } finally {
      setCreatingProject(false);
    }
  }

  function onCreateAction(action: CalendarCreateAction) {
    if (!createMenu) return;
    const dateKey = formatDateKey(createMenu.date);
    if (action === "project") {
      void createProject(createMenu.date);
      return;
    }
    const kindMap: Record<
      Exclude<CalendarCreateAction, "project">,
      CalendarEntryKind
    > = {
      rental: "RENTAL",
      task: "TASK",
      day_off: "DAY_OFF",
    };
    setForm({ kind: kindMap[action], dateKey, entryId: null });
  }

  const { fitLanes, mobileLaneHeight } = useLaneFit(weeksRef, showingDesktop);
  const tt = showingDesktop ? DENSITY_TIMETREE_DESKTOP : DENSITY_TIMETREE;
  const density: CalendarDensity = showingDesktop
    ? { ...tt, maxLanes: fitLanes }
    : { ...tt, maxLanes: 6, laneHeight: mobileLaneHeight };
  const barFont = showingDesktop ? 12 : mobileLaneHeight >= 16 ? 11 : 10;

  const { swipeRef, swipeTx, swipeSettle } = useMonthSwipe(shiftMonth);

  const weekdayLabels = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
  const desktopPeekOpen =
    showingDesktop && (dayPanelOpen || !!openQuoteId || !!openEntryId);
  const dashVisible = dashOpen;

  const monthNav = (
    <div className="flex shrink-0 items-center gap-1.5">
      <Button type="button" variant="ghost" size="sm" onClick={goToday}>
        Сегодня
      </Button>
      {showingDesktop ? (
        <>
          <Button
            variant="outline"
            size="sm"
            className="size-8 rounded-full !px-0"
            onClick={() => shiftMonth(-1)}
            aria-label="Предыдущий месяц"
          >
            ←
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="size-8 rounded-full !px-0"
            onClick={() => shiftMonth(1)}
            aria-label="Следующий месяц"
          >
            →
          </Button>
        </>
      ) : null}
    </div>
  );

  const peekEvent = (
    <>
      {openQuoteId ? (
        <ProjectModal
          open
          quoteId={openQuoteId}
          embedded
          onClose={closeEventPeek}
          onChanged={reload}
          onCopied={(id) => {
            setOpenQuoteId(id);
            reload();
          }}
        />
      ) : openEntryId ? (
        <CalendarEntryModal
          open
          entryId={openEntryId}
          embedded
          onClose={closeEventPeek}
          onEdit={(entry) => {
            setOpenEntryId(null);
            setForm({
              kind: entry.kind,
              dateKey: entry.date,
              entryId: entry.id,
            });
          }}
          onDeleted={reload}
          onChanged={reload}
        />
      ) : dayPanelOpen ? (
        <DayAgenda
          date={selectedDay}
          items={selectedItems}
          canCreate={canCreate}
          onOpen={(item) => openItem(item, true)}
          onAdd={openCreate}
          onClose={closePeek}
          headingId="cal-day-title"
        />
      ) : null}
    </>
  );

  return (
    <div className="cal-page w-full">
      <header
        className={cn(
          "flex shrink-0 items-center justify-between gap-2 py-1 md:py-2",
          showingDesktop ? "px-1" : "px-3",
        )}
      >
        <CalendarMonthYearJump year={year} month={month} onJump={jumpTo} />
        {monthNav}
      </header>

      <div
        className={cn(
          "cal-filters flex shrink-0 items-center gap-y-1",
          showingDesktop ? "flex-wrap gap-x-3 px-1 pb-1.5" : "gap-x-1 px-2 pb-1",
        )}
        role="group"
        aria-label="Фильтры календаря"
      >
        <button
          type="button"
          aria-pressed={filters.mine}
          onClick={toggleMine}
          title="Только мои мероприятия и записи"
          className={cn(
            "inline-flex h-7 shrink-0 items-center rounded-[var(--radius-sm)] border px-2 text-caption font-medium transition-colors",
            filters.mine
              ? "border-[var(--accent)] bg-[var(--selected)] text-[var(--ink)]"
              : "border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]",
          )}
        >
          Свои
        </button>
        <span className="mx-0.5 h-3 w-px shrink-0 bg-[var(--line)]" aria-hidden />
        <OwnerTagsPicker
          label=""
          compact
          value={CATALOG_OWNER_VALUES.filter((value) => filters.companies[value])}
          onChange={setCompanies}
        />
        <span className="mx-0.5 h-3 w-px shrink-0 bg-[var(--line)]" aria-hidden />
        {KIND_FILTERS.map((kind) => (
          <FilterChip
            key={kind}
            label={KIND_FILTER_LABELS[kind]}
            color={ENTRY_KIND_COLORS[kind]}
            active={filters.kinds[kind]}
            onToggle={() => toggleKind(kind)}
            showLabel={showingDesktop}
          />
        ))}
      </div>

      <div className="cal-tt">
        <div className="cal-tt-main">
        {showingDesktop ? (
          <div className="cal-dash-host pointer-events-none absolute inset-0 z-20 overflow-hidden">
            <div className="sticky top-[calc(var(--app-topbar-height)+0.75rem)] mr-auto w-[19.5rem]">
              <aside
                className={cn(
                  "cal-dash-overlay",
                  !dashVisible && "is-closed",
                  dashMotion && "is-motion",
                )}
                onTransitionEnd={(e) => {
                  if (e.propertyName === "transform") setDashMotion(false);
                }}
              >
                <CalendarDashboard
                  onOpenQuote={(id) => {
                    setPeekReturnToDay(false);
                    setDayPanelOpen(false);
                    setOpenEntryId(null);
                    setOpenQuoteId(id);
                  }}
                  onOpenEntry={(id) => {
                    setPeekReturnToDay(false);
                    setDayPanelOpen(false);
                    setOpenQuoteId(null);
                    setOpenEntryId(id);
                  }}
                  onTasksChanged={reload}
                  onAlertsChange={setDashAlerts}
                />
              </aside>
              <div className="cal-dash-fab-float">
                <CalendarDashToggle
                  collapsed={!dashOpen}
                  hasAlerts={dashAlerts}
                  onClick={toggleDash}
                />
              </div>
            </div>
          </div>
        ) : null}
        <div className="cal-tt-weekdays flex">
          <div className="cal-tt-weeknum" aria-hidden />
          <div className="grid min-w-0 flex-1 grid-cols-7">
            {weekdayLabels.map((d, i) => (
              <div
                key={d}
                className={cn(
                  showingDesktop ? "py-1.5" : "py-0.5",
                  "text-center text-caption font-medium",
                  i >= 5 ? "text-weekend" : "text-[var(--muted)]",
                )}
              >
                {d}
              </div>
            ))}
          </div>
        </div>

        <div
          ref={swipeRef}
          className="cal-tt-swipe"
        >
          <div
            className={cn("cal-tt-swipe-track", swipeSettle && "is-settle")}
            style={{
              transform: `translate3d(calc(-33.333333% + ${swipeTx}px), 0, 0)`,
            }}
          >
            {pages.map((page) => (
              <div key={page.key} className="cal-tt-swipe-page">
                <MonthWeeks
                  layouts={page.layouts}
                  month={page.month}
                  density={density}
                  showingDesktop={showingDesktop}
                  todayKey={todayKey}
                  selectedKey={selectedKey}
                  barFont={barFont}
                  weeksRef={page.month === month && page.year === year ? weeksRef : undefined}
                  onDayClick={onDayClick}
                  onOpenItem={(item, day) => {
                    setSelectedDay(day);
                    openItem(item);
                  }}
                />
              </div>
            ))}
          </div>
        </div>
        </div>

        {showingDesktop ? (
          <aside
            className={cn("cal-tt-peek", desktopPeekOpen && "is-open")}
            aria-hidden={!desktopPeekOpen}
          >
            <div className="cal-tt-peek-inner">{peekEvent}</div>
          </aside>
        ) : null}
      </div>

      {!showingDesktop ? (
        <SideDrawer
          open={dayPanelOpen}
          onClose={closePeek}
          closeOnEscape={!openQuoteId && !openEntryId}
          labelledBy="cal-day-title"
          className="calendar-sheet"
        >
          <DayAgenda
            date={selectedDay}
            items={selectedItems}
            allItems={items}
            canCreate={canCreate}
            onOpen={(item) => openItem(item, true)}
            onAdd={openCreate}
            onClose={closePeek}
            onShiftDay={shiftSelectedDay}
            headingId="cal-day-title"
          />
        </SideDrawer>
      ) : null}

      <CalendarCreateMenu
        open={!!createMenu && !creatingProject}
        x={createMenu?.x ?? 0}
        y={createMenu?.y ?? 0}
        role={role}
        onClose={() => setCreateMenu(null)}
        onSelect={onCreateAction}
      />

      {form && (
        <CalendarEntryFormModal
          open
          kind={form.kind}
          dateKey={form.dateKey}
          entryId={form.entryId}
          onClose={() => setForm(null)}
          onSaved={reload}
        />
      )}

      {!showingDesktop ? (
        <>
          <CalendarEntryModal
            open={!!openEntryId}
            entryId={openEntryId}
            onClose={closeEventPeek}
            onEdit={(entry) => {
              setOpenEntryId(null);
              setForm({
                kind: entry.kind,
                dateKey: entry.date,
                entryId: entry.id,
              });
            }}
            onDeleted={reload}
            onChanged={reload}
          />
          <ProjectModal
            open={!!openQuoteId}
            quoteId={openQuoteId}
            onClose={closeEventPeek}
            onChanged={reload}
            onCopied={(id) => {
              setOpenQuoteId(id);
              reload();
            }}
          />
        </>
      ) : null}
    </div>
  );
}
