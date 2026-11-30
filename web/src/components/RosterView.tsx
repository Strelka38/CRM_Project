"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  CalendarEntryFormModal,
  type CalendarEntryKind,
} from "@/components/CalendarEntryFormModal";
import { CalendarEntryModal } from "@/components/CalendarEntryModal";
import { useLayoutDensity } from "@/components/LayoutDensityProvider";
import { ProjectModal } from "@/components/ProjectModal";
import { SideDrawer } from "@/components/ui";
import { useRememberedState } from "@/lib/use-view-memory";
import { cn } from "@/lib/cn";
import type { CatalogOwnerValue } from "@/lib/catalog-owner";
import {
  addDays,
  formatDateKey,
  parseEventDate,
  startOfDay,
} from "@/lib/dates";
import { freelancerNamesMatch } from "@/lib/freelancer-directory";
import {
  eachDateKey,
  itemsOnRosterDay,
  personHasRosterRole,
  personMatchesRosterOwners,
  personMatchesSpecialtyFilter,
  rankRosterPeople,
  rosterBarLabel,
  rosterItemPast,
  rosterItemMatchesFirms,
  isRosterZoneMark,
  isRosterPersonSlotLocked,
  collapseRosterDutyMarks,
  dateInRosterResizeWindow,
  rosterPersonMatchesQuery,
  rosterSpecialtyFilterForSlot,
  type RosterItem,
  type RosterKind,
  type RosterPerson,
  type RosterSpecialtyFilter,
} from "@/lib/roster";
import {
  persistRosterView,
  readStoredRosterView,
} from "@/lib/view-position";
import { useHydrated } from "./calendar-view/useHydrated";
import {
  fetchAssignmentConflicts,
  fetchRoster,
  type RosterResponse,
} from "./roster/api";
import { dateFromPoint, hitTarget } from "./roster/dom";
import {
  buildDayRange,
  formatRosterRange,
  resizedSpanDays,
  segmentsForDays,
  slotRef,
  startOfWeekMonday,
  weekLaneCount,
  weekRowHeight,
} from "./roster/layout";
import { RosterDateHeader, RosterDayColumns } from "./roster/RosterDayGrid";
import { RosterDayAgenda } from "./roster/RosterDayAgenda";
import { RosterLanes } from "./roster/RosterLanes";
import {
  RosterConflictModal,
  RosterPastConfirmModal,
} from "./roster/RosterModals";
import { RosterPeopleDock } from "./roster/RosterPeopleDock";
import { RosterToolbar } from "./roster/RosterToolbar";
import { RosterZoomPad } from "./roster/RosterZoomPad";
import type { ConflictWarnState, DragState } from "./roster/types";
import { useRosterViewport } from "./roster/useRosterViewport";
import {
  DENSITY_DESKTOP,
  DENSITY_MOBILE,
  LEFT_PACK_BUFFER,
  RIGHT_PACK_BUFFER,
  clampRosterLaneZoom,
  clampRosterZoom,
  densityForLaneZoom,
  persistRosterLaneZoom,
  persistRosterZoom,
  readStoredRosterLaneZoom,
  readStoredRosterZoom,
  rosterVisibleDaysForZoom,
} from "./roster/zoom";
import { RosterBoard, RosterViewToggle } from "./roster/RosterBoard";

export function RosterView() {
  const { showingDesktop } = useLayoutDensity();
  const [view, setView] = useRememberedState<"board" | "lanes">("roster.view", "board");
  const toggle = <RosterViewToggle value={view} onChange={setView} />;
  if (view === "board") {
    return <RosterBoard showingDesktop={showingDesktop} viewToggle={toggle} />;
  }
  return (
    <>
      <div className={cn("flex justify-end", showingDesktop ? "px-5 pt-4 md:px-7" : "px-4 pt-2")}>
        {toggle}
      </div>
      <RosterLanesView />
    </>
  );
}

function RosterLanesView() {
  const { showingDesktop } = useLayoutDensity();
  const [viewStart, setViewStart] = useState(() => startOfWeekMonday(new Date()));
  const [viewReady, setViewReady] = useState(false);
  const [dayZoom, setDayZoom] = useState(1);
  const [laneZoom, setLaneZoom] = useState(1);
  const [zoomMotion, setZoomMotion] = useState(false);
  const [items, setItems] = useState<RosterItem[]>([]);
  const [people, setPeople] = useState<RosterPerson[]>([]);
  const [freelancers, setFreelancers] = useState<RosterPerson[]>([]);
  const [peopleKind, setPeopleKind] = useRememberedState<"staff" | "freelancer">(
    "roster.peopleKind",
    "staff",
  );
  const [kinds, setKinds] = useRememberedState<Record<RosterKind, boolean>>(
    "roster.kinds",
    { EVENT: true, RENTAL: true, TASK: true },
  );
  const [ownerFilter, setOwnerFilter] = useRememberedState<
    Record<CatalogOwnerValue, boolean>
  >("roster.owners", {
    SHOW_MASTER: true,
    DIAKOM: true,
    NE_EVENT: true,
  });
  const [selectedDay, setSelectedDay] = useState(() => startOfDay(new Date()));
  const [dayPanelOpen, setDayPanelOpen] = useState(false);
  const [openQuoteId, setOpenQuoteId] = useState<string | null>(null);
  const [openEntryId, setOpenEntryId] = useState<string | null>(null);
  const [entryForm, setEntryForm] = useState<{
    kind: CalendarEntryKind;
    dateKey: string;
    entryId: string;
  } | null>(null);
  const [peopleQuery, setPeopleQuery] = useState("");
  const [specialtyFilter, setSpecialtyFilter] =
    useState<RosterSpecialtyFilter | null>(null);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [peopleCursor, setPeopleCursor] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [dropHint, setDropHint] = useState<string | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [conflictWarn, setConflictWarn] = useState<ConflictWarnState | null>(null);
  const [pastConfirm, setPastConfirm] = useState<{
    run: (forcePast: boolean) => Promise<void>;
  } | null>(null);

  function closePeoplePanel() {
    setPeopleOpen(false);
    setSelectedSlotId(null);
    setPeopleQuery("");
    setSpecialtyFilter(null);
  }

  const hydrated = useHydrated();
  // Сохранённые вид и зум — только на клиенте, после гидрации.
  if (hydrated && !viewReady) {
    const stored = readStoredRosterView();
    if (stored) {
      setViewStart(stored.viewStart);
      setSelectedDay(stored.selectedDay);
    }
    setDayZoom(readStoredRosterZoom());
    setLaneZoom(readStoredRosterLaneZoom());
    setViewReady(true);
  }


  useEffect(() => {
    if (!viewReady) return;
    persistRosterView({ viewStart, selectedDay });
  }, [viewReady, viewStart, selectedDay]);

  useEffect(() => {
    if (!viewReady) return;
    persistRosterZoom(dayZoom);
  }, [viewReady, dayZoom]);

  useEffect(() => {
    if (!viewReady) return;
    persistRosterLaneZoom(laneZoom);
  }, [viewReady, laneZoom]);

  useEffect(() => {
    if (!peopleOpen && !selectedSlotId) return;
    function onPointerDown(e: PointerEvent) {
      const t = e.target as HTMLElement | null;
      if (!t) return;
      if (t.closest("[data-roster-people]")) return;
      if (t.closest("[data-roster-slot]")) return;
      if (t.closest("[role='dialog']")) return;
      closePeoplePanel();
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [peopleOpen, selectedSlotId]);

  const visibleDayCount = rosterVisibleDaysForZoom(dayZoom);
  /** Буфер слева держит упаковку после ухода длинных мероприятий из кадра. */
  const renderDayCount = visibleDayCount + LEFT_PACK_BUFFER + RIGHT_PACK_BUFFER;
  const visibleDays = useMemo(
    () => buildDayRange(addDays(viewStart, -LEFT_PACK_BUFFER), renderDayCount),
    [viewStart, renderDayCount],
  );
  const viewEnd = visibleDays[visibleDays.length - 1 - RIGHT_PACK_BUFFER]!;
  const from = formatDateKey(addDays(viewStart, -21));
  const to = formatDateKey(addDays(viewEnd, 21));
  const earnMonth = (
    items.find((i) => i.id === selectedSlotId)?.start || formatDateKey(viewStart)
  ).slice(0, 7);

  function applyRosterResponse({ ok, data }: RosterResponse) {
    if (!ok) {
      setError(typeof data?.error === "string" ? data.error : "Не удалось загрузить срост");
      return;
    }
    setItems(Array.isArray(data?.items) ? data.items : []);
    setPeople(Array.isArray(data?.people) ? data.people : []);
    setFreelancers(Array.isArray(data?.freelancers) ? data.freelancers : []);
  }

  async function reload() {
    applyRosterResponse(await fetchRoster(from, to, earnMonth));
  }

  useEffect(() => {
    if (!viewReady) return;
    void fetchRoster(from, to, earnMonth).then(applyRosterResponse);
  }, [from, to, earnMonth, viewReady]);


  const todayKey = formatDateKey(new Date());
  const selectedKey = formatDateKey(selectedDay);

  const visibleItems = useMemo(() => {
    return collapseRosterDutyMarks(
      items
        .filter((item) => kinds[item.kind])
        .filter((item) => rosterItemMatchesFirms(item, ownerFilter))
        .map((item) => {
          if (drag?.mode === "resize" && drag.itemId === item.id) {
            return { ...item, start: drag.start, end: drag.end };
          }
          return item;
        }),
    );
  }, [items, kinds, ownerFilter, drag]);

  const viewLayout = useMemo(
    () => ({ days: visibleDays, segs: segmentsForDays(visibleDays, visibleItems) }),
    [visibleDays, visibleItems],
  );

  const selectedItems = useMemo(
    () => itemsOnRosterDay(visibleItems, selectedKey),
    [visibleItems, selectedKey],
  );

  const selectedSlot = useMemo(
    () => items.find((i) => i.id === selectedSlotId) || null,
    [items, selectedSlotId],
  );

  const rangeLabel = formatRosterRange(viewStart, viewEnd);

  const rankedPeople = useMemo(() => {
    const source = peopleKind === "freelancer" ? freelancers : people;
    const base = source.filter(
      (p) =>
        rosterPersonMatchesQuery(p, peopleQuery) &&
        (peopleKind === "freelancer" ||
          personMatchesRosterOwners(p, ownerFilter)),
    );
    let pool = base;
    if (specialtyFilter) {
      pool = base.filter((p) =>
        personMatchesSpecialtyFilter(p, specialtyFilter),
      );
    }
    const dates = selectedSlot
      ? eachDateKey(selectedSlot.start, selectedSlot.end)
      : [selectedKey];
    return rankRosterPeople(pool, dates);
  }, [people, freelancers, peopleKind, peopleQuery, specialtyFilter, selectedSlot, selectedKey, ownerFilter]);

  function shiftDays(delta: number) {
    const el = viewRef.current;
    if (el && dayWidth > 0) {
      el.scrollBy({ left: delta * dayWidth, behavior: "smooth" });
      return;
    }
    setViewStart((prev) => addDays(prev, delta));
  }

  function goToday() {
    const t = startOfDay(new Date());
    setViewStart(startOfWeekMonday(t));
    setSelectedDay(t);
    scrollToAnchorRef.current = true;
    if (showingDesktop) setDayPanelOpen(true);
  }

  function nudgeZoom(dir: 1 | -1) {
    setZoomMotion(true);
    setDayZoom((z) => clampRosterZoom(z + dir * 0.12));
    scrollToAnchorRef.current = true;
  }

  function nudgeLaneZoom(dir: 1 | -1) {
    setZoomMotion(true);
    setLaneZoom((z) => clampRosterLaneZoom(z + dir * 0.1));
  }

  const {
    viewRef,
    dayWidth,
    scrollToAnchorRef,
    onRosterScroll,
    onGrabPanPointerDown,
    onGrabPanPointerMove,
    onGrabPanPointerUp,
    consumeSuppressedDayClick,
  } = useRosterViewport({
    viewStart,
    setViewStart,
    visibleDayCount,
    renderDayCount,
    setDayZoom,
    setZoomMotion,
    dragging: drag !== null,
  });
  const peopleSearchRef = useRef<HTMLInputElement>(null);
  const peopleListRef = useRef<HTMLUListElement>(null);


  useEffect(() => {
    if (!peopleOpen) return;
    peopleSearchRef.current?.focus();
  }, [peopleOpen, selectedSlotId]);

  // Курсор списка людей: в начало при смене слота / поиска / фильтров, в пределах списка.
  const cursorResetDeps = [
    peopleOpen,
    selectedSlotId,
    peopleQuery,
    specialtyFilter,
    ownerFilter,
    peopleKind,
  ] as const;
  const [prevCursorResetDeps, setPrevCursorResetDeps] = useState(cursorResetDeps);
  if (cursorResetDeps.some((dep, i) => !Object.is(dep, prevCursorResetDeps[i]))) {
    setPrevCursorResetDeps(cursorResetDeps);
    if (peopleOpen) setPeopleCursor(0);
  }
  const peopleCursorMax = Math.max(0, rankedPeople.length - 1);
  if (peopleCursor >= rankedPeople.length && peopleCursor !== peopleCursorMax) {
    setPeopleCursor(peopleCursorMax);
  }

  useEffect(() => {
    if (!peopleOpen) return;
    const id = rankedPeople[peopleCursor]?.person.id;
    if (!id) return;
    const root = peopleListRef.current;
    const el = root?.querySelector(`[data-roster-user="${id}"]`);
    if (el instanceof HTMLElement) el.scrollIntoView({ block: "nearest" });
  }, [peopleCursor, peopleOpen, rankedPeople]);
  useEffect(() => {
    if (!zoomMotion) return;
    const t = window.setTimeout(() => setZoomMotion(false), 80);
    return () => window.clearTimeout(t);
  }, [zoomMotion, dayZoom, laneZoom]);


  function onDayAreaClick(day: Date) {
    if (consumeSuppressedDayClick()) return;
    setSelectedDay(startOfDay(day));
    setDayPanelOpen(true);
  }

  function openItem(item: RosterItem) {
    selectSlot(item);
  }

  function confirmIfPast(
    involved: RosterItem[],
    run: (forcePast: boolean) => Promise<void>,
  ) {
    if (!involved.some((item) => rosterItemPast(item))) {
      void run(false);
      return;
    }
    setPastConfirm({ run });
  }

  function selectSlot(item: RosterItem) {
    if (isRosterZoneMark(item) || isRosterPersonSlotLocked(item)) {
      if (item.quoteId) setOpenQuoteId(item.quoteId);
      else if (item.entryId) setOpenEntryId(item.entryId);
      return;
    }
    setSelectedSlotId(item.id);
    setPeopleQuery("");
    setSpecialtyFilter(rosterSpecialtyFilterForSlot(item));
    setPeopleOpen(true);
    setDayPanelOpen(false);
    setError("");
  }

  async function unassignItem(item: RosterItem) {
    if (item.vacant || isRosterPersonSlotLocked(item)) return;
    confirmIfPast([item], async (forcePast) => {
      await postMove({
        source: { type: "slot", slot: slotRef(item) },
        target: { type: "unassign" },
        forcePast,
      });
    });
  }

  async function assignPersonToItem(
    person: RosterPerson,
    item: RosterItem,
    force = false,
    forcePast = false,
  ) {
    if (isRosterPersonSlotLocked(item)) {
      if (item.quoteId) setOpenQuoteId(item.quoteId);
      closePeoplePanel();
      return;
    }
    if (item.userId && person.kind !== "freelancer" && item.userId === person.id) {
      closePeoplePanel();
      return;
    }
    if (
      person.kind === "freelancer" &&
      item.freelancer &&
      freelancerNamesMatch(item.name, person.name)
    ) {
      closePeoplePanel();
      return;
    }
    if (person.kind === "freelancer" && item.source !== "quote") {
      setError("Фрилансера можно назначить только на слот сметы");
      return;
    }
    if (rosterItemPast(item) && !forcePast) {
      setPastConfirm({
        run: (nextForce) => assignPersonToItem(person, item, force, nextForce),
      });
      return;
    }
    if (!personHasRosterRole(person, item)) {
      setError(
        `У ${person.name} нет специальности «${item.role || "должность"}»`,
      );
      return;
    }
    if (item.quoteId && person.kind !== "freelancer" && !force) {
      setBusy(true);
      try {
        const data = await fetchAssignmentConflicts(item.quoteId, person.id);
        if (data) {
          const conflicts = data.conflicts || [];
          const dayOffs = data.dayOffs || [];
          const calendarBusy = data.calendarBusy || [];
          if (conflicts.length || dayOffs.length || calendarBusy.length) {
            setConflictWarn({
              userName: person.name,
              userId: person.id,
              itemId: item.id,
              conflicts,
              dayOffs,
              calendarBusy,
            });
            return;
          }
        }
      } finally {
        setBusy(false);
      }
    }
    await postMove({
      source:
        person.kind === "freelancer"
          ? { type: "freelancer", freelancerId: person.id }
          : { type: "user", userId: person.id },
      target: { type: "slot", slot: slotRef(item) },
      forcePast,
    });
    setConflictWarn(null);
    closePeoplePanel();
  }

  async function postMove(body: unknown) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/roster/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(
          typeof data?.error === "string" ? data.error : "Не удалось перенести",
        );
        return;
      }
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function postSpan(
    item: RosterItem,
    fromDay: number,
    toDay: number,
    forcePast = false,
  ) {
    if (!item.quoteId) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/roster/span", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quoteId: item.quoteId,
          assignmentIds: item.assignmentIds,
          fromDay,
          toDay,
          forcePast,
        }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(
          typeof data?.error === "string" ? data.error : "Не удалось растянуть слот",
        );
        return;
      }
      await reload();
    } finally {
      setBusy(false);
    }
  }

  function onBarPointerDown(e: ReactPointerEvent, item: RosterItem) {
    if (e.button !== 0 || isRosterZoneMark(item) || isRosterPersonSlotLocked(item)) {
      return;
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({
      mode: "move",
      itemId: item.id,
      x: e.clientX,
      y: e.clientY,
      moved: false,
    });
  }

  function onHandlePointerDown(
    e: ReactPointerEvent,
    item: RosterItem,
    edge: "start" | "end",
  ) {
    if (
      e.button !== 0 ||
      !item.resizable ||
      item.vacant ||
      isRosterPersonSlotLocked(item)
    ) {
      return;
    }
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({
      mode: "resize",
      itemId: item.id,
      edge,
      start: item.start,
      end: item.end,
    });
  }

  function onUserPointerDown(e: ReactPointerEvent, person: RosterPerson) {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({
      mode: "user",
      userId: person.id,
      kind: person.kind === "freelancer" ? "freelancer" : "staff",
      name: person.name,
      x: e.clientX,
      y: e.clientY,
      moved: false,
    });
  }

  function onPointerMove(e: ReactPointerEvent) {
    if (!drag) return;
    if (drag.mode === "resize") {
      const dayKey = dateFromPoint(e.clientX, e.clientY);
      if (!dayKey) return;
      const item = items.find((i) => i.id === drag.itemId);
      if (!item?.eventStart) return;
      if (!dateInRosterResizeWindow(item, dayKey)) return;
      if (!parseEventDate(dayKey)) return;
      if (drag.edge === "start") {
        if (dayKey > drag.end) return;
        setDrag({ ...drag, start: dayKey });
      } else {
        if (dayKey < drag.start) return;
        setDrag({ ...drag, end: dayKey });
      }
      return;
    }

    const moved =
      drag.moved ||
      Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5;
    setDrag({ ...drag, x: e.clientX, y: e.clientY, moved });
    if (!moved) return;
    const ignore = drag.mode === "move" ? drag.itemId : undefined;
    const hit = hitTarget(e.clientX, e.clientY, ignore);
    setDropHint(
      hit?.type === "slot"
        ? hit.id
        : hit?.type === "day"
          ? `day:${hit.dateKey}`
          : hit?.type === "unassign" || hit?.type === "user"
            ? "unassign"
            : null,
    );
  }

  async function onPointerUp(e: ReactPointerEvent) {
    if (!drag) return;
    const current = drag;
    setDrag(null);
    setDropHint(null);

    if (current.mode === "resize") {
      const item = items.find((i) => i.id === current.itemId);
      if (!item) return;
      const span = resizedSpanDays(item, current.start, current.end);
      if (!span) return;
      confirmIfPast([item], async (forcePast) => {
        await postSpan(item, span.fromDay, span.toDay, forcePast);
      });
      return;
    }

    if (!current.moved) {
      if (current.mode === "move") {
        const item = items.find((i) => i.id === current.itemId);
        if (item) selectSlot(item);
      }
      return;
    }

    const ignore = current.mode === "move" ? current.itemId : undefined;
    const hit = hitTarget(e.clientX, e.clientY, ignore);
    if (!hit) return;

    if (current.mode === "user") {
      if (hit.type !== "slot") return;
      const target = items.find((i) => i.id === hit.id);
      if (!target) return;
      const pool = current.kind === "freelancer" ? freelancers : people;
      const person = pool.find((p) => p.id === current.userId);
      if (!person) return;
      await assignPersonToItem(person, target);
      return;
    }

    const source = items.find((i) => i.id === current.itemId);
    if (!source || source.vacant) return;
    if (hit.type === "slot") {
      const target = items.find((i) => i.id === hit.id);
      if (!target || target.id === source.id) return;
      confirmIfPast([source, target], async (forcePast) => {
        await postMove({
          source: { type: "slot", slot: slotRef(source) },
          target: { type: "slot", slot: slotRef(target) },
          forcePast,
        });
      });
      return;
    }
    if (hit.type === "user") {
      confirmIfPast([source], async (forcePast) => {
        await postMove({
          source:
            hit.kind === "freelancer"
              ? { type: "freelancer", freelancerId: hit.userId }
              : { type: "user", userId: hit.userId },
          target: { type: "slot", slot: slotRef(source) },
          forcePast,
        });
      });
      return;
    }
    if (hit.type === "unassign") {
      await unassignItem(source);
      return;
    }
    confirmIfPast([source], async (forcePast) => {
      await postMove({
        source: { type: "slot", slot: slotRef(source) },
        target: { type: "day", dateKey: hit.dateKey },
        forcePast,
      });
    });
  }

  const tt = densityForLaneZoom(
    showingDesktop ? DENSITY_DESKTOP : DENSITY_MOBILE,
    laneZoom,
  );
  const barFont = showingDesktop ? 11 : 10;
  const colCount = visibleDays.length;
  const weekStart = startOfWeekMonday(viewStart);
  const nextWeekFrom = addDays(weekStart, 7);
  const viewSegs = viewLayout.segs;
  const lanes = weekLaneCount(viewSegs);
  const rowH = weekRowHeight(tt, viewSegs);
  const dragSource = drag?.mode === "move"
    ? items.find((i) => i.id === drag.itemId)
    : null;
  const dragLabel =
    drag?.mode === "user"
      ? drag.name
      : dragSource
        ? rosterBarLabel(dragSource)
        : null;

  const highlightedPersonId = rankedPeople[peopleCursor]?.person.id ?? null;

  function onPeopleKeyDown(e: ReactKeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      closePeoplePanel();
      return;
    }
    if (rankedPeople.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setPeopleCursor((i) => Math.min(rankedPeople.length - 1, i + 1));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setPeopleCursor((i) => Math.max(0, i - 1));
      return;
    }
    if (e.key === "Enter") {
      const row = rankedPeople[peopleCursor];
      if (!row || !selectedSlot) return;
      e.preventDefault();
      void assignPersonToItem(row.person, selectedSlot);
    }
  }

  return (
    <div
      className={cn(
        "roster-page mx-auto w-full",
        showingDesktop ? "px-4 pt-5 md:px-6" : "px-0 pb-20 pt-1",
      )}
    >
      <RosterToolbar
        rangeLabel={rangeLabel}
        showingDesktop={showingDesktop}
        kinds={kinds}
        ownerFilter={ownerFilter}
        onToday={goToday}
        onShiftDays={shiftDays}
        onToggleKind={(kind) => setKinds((prev) => ({ ...prev, [kind]: !prev[kind] }))}
        onToggleOwner={(owner) =>
          setOwnerFilter((prev) => ({
            ...prev,
            [owner]: !prev[owner],
          }))
        }
      />

      {error ? (
        <p className={cn("pb-2 text-sm text-[var(--danger)]", showingDesktop ? "px-1" : "px-4")}>
          {error}
        </p>
      ) : null}

      <div className={cn("relative flex min-h-0 flex-1 flex-col", showingDesktop && "px-1")}>
        <div
          ref={viewRef}
          className="roster-pan-viewport relative flex min-h-0 min-w-0 flex-1 flex-col"
          onScroll={onRosterScroll}
          onPointerDown={onGrabPanPointerDown}
          onPointerMove={onGrabPanPointerMove}
          onPointerUp={onGrabPanPointerUp}
          onPointerCancel={onGrabPanPointerUp}
        >
          <div
            className="roster-pan-track flex min-h-0 flex-1 flex-col"
            style={{
              width: colCount * dayWidth,
              minWidth: colCount * dayWidth,
            }}
          >
          <RosterDateHeader
            visibleDays={visibleDays}
            colCount={colCount}
            dayWidth={dayWidth}
            todayKey={todayKey}
            selectedKey={selectedKey}
            dropHint={dropHint}
            nextWeekFrom={nextWeekFrom}
            dayNumHeight={tt.dayNumHeight}
            showingDesktop={showingDesktop}
            onDayClick={onDayAreaClick}
          />

          <div
            className="roster-week-scroll flex-1"
            data-roster-week={visibleDays.map((d) => formatDateKey(d)).join(",")}
          >
            <RosterDayColumns
              visibleDays={visibleDays}
              colCount={colCount}
              dayWidth={dayWidth}
              dropHint={dropHint}
              nextWeekFrom={nextWeekFrom}
              onDayClick={onDayAreaClick}
            />
            <RosterLanes
              segs={viewSegs}
              lanes={lanes}
              rowH={rowH}
              colCount={colCount}
              tt={tt}
              barFont={barFont}
              zoomMotion={zoomMotion}
              drag={drag}
              dropHint={dropHint}
              selectedSlotId={selectedSlotId}
              onOpenQuote={setOpenQuoteId}
              onOpenEntry={setOpenEntryId}
              onSelectSlot={selectSlot}
              onUnassign={unassignItem}
              onBarPointerDown={onBarPointerDown}
              onHandlePointerDown={onHandlePointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
            />
          </div>
          </div>
        </div>

        <RosterZoomPad onLaneZoom={nudgeLaneZoom} onDayZoom={nudgeZoom} />

        <RosterPeopleDock
          peopleOpen={peopleOpen}
          peopleKind={peopleKind}
          peopleQuery={peopleQuery}
          rankedPeople={rankedPeople}
          highlightedPersonId={highlightedPersonId}
          selectedSlot={selectedSlot}
          dropHint={dropHint}
          dragMoving={drag?.mode === "move" && drag.moved}
          searchRef={peopleSearchRef}
          listRef={peopleListRef}
          onOpen={() => setPeopleOpen(true)}
          onClose={closePeoplePanel}
          onPeopleKind={setPeopleKind}
          onQueryChange={setPeopleQuery}
          onKeyDown={onPeopleKeyDown}
          onHoverIndex={setPeopleCursor}
          onAssign={(person, slot) => assignPersonToItem(person, slot)}
          onUserPointerDown={onUserPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        />
      </div>

      {drag && drag.mode !== "resize" && drag.moved && dragLabel ? (
        <div
          className="pointer-events-none fixed z-[80] rounded-md px-2 py-1 text-caption font-medium text-white shadow-lg"
          style={{
            left: drag.x + 12,
            top: drag.y + 12,
            background: "var(--accent)",
          }}
        >
          {dragLabel}
        </div>
      ) : null}

      <SideDrawer
        open={dayPanelOpen}
        onClose={() => setDayPanelOpen(false)}
        labelledBy="roster-day-title"
        closeOnEscape={!openQuoteId && !openEntryId}
      >
        <RosterDayAgenda
          date={selectedDay}
          items={selectedItems}
          selectedId={selectedSlotId}
          onOpen={openItem}
          onUnassign={unassignItem}
          busy={busy}
          onClose={() => setDayPanelOpen(false)}
        />
      </SideDrawer>

      <CalendarEntryModal
        open={!!openEntryId}
        entryId={openEntryId}
        onClose={() => setOpenEntryId(null)}
        onEdit={(entry) => {
          setOpenEntryId(null);
          setEntryForm({
            kind: entry.kind,
            dateKey: entry.date,
            entryId: entry.id,
          });
        }}
        onDeleted={reload}
        onChanged={reload}
      />

      {entryForm ? (
        <CalendarEntryFormModal
          open
          kind={entryForm.kind}
          dateKey={entryForm.dateKey}
          entryId={entryForm.entryId}
          onClose={() => setEntryForm(null)}
          onSaved={reload}
        />
      ) : null}

      <ProjectModal
        open={!!openQuoteId}
        quoteId={openQuoteId}
        onClose={() => {
          setOpenQuoteId(null);
          void reload();
        }}
        onChanged={() => {
          void reload();
        }}
        onCopied={(id) => {
          setOpenQuoteId(id);
          void reload();
        }}
      />

      <RosterConflictModal
        conflictWarn={conflictWarn}
        busy={busy}
        onClose={() => setConflictWarn(null)}
        onForce={() => {
          if (!conflictWarn) return;
          const item = items.find((i) => i.id === conflictWarn.itemId);
          const person = people.find((p) => p.id === conflictWarn.userId);
          if (!item || !person) return;
          void assignPersonToItem(
            person,
            item,
            true,
            rosterItemPast(item),
          );
        }}
      />

      <RosterPastConfirmModal
        open={Boolean(pastConfirm)}
        busy={busy}
        onClose={() => setPastConfirm(null)}
        onConfirm={() => {
          const run = pastConfirm?.run;
          setPastConfirm(null);
          if (run) void run(true);
        }}
      />
    </div>
  );
}