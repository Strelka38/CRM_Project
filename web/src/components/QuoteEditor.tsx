"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import type { PickedCatalogItem, PickedKit } from "@/components/CatalogPicker";
import { useIsMobile } from "@/components/LayoutDensityProvider";
import { QuoteHistoryPanel } from "@/components/QuoteHistoryModal";
import { QuoteSummary } from "@/components/QuoteSummary";
import { QuoteZoneTabs, type ZoneTab } from "@/components/QuoteZoneTabs";
import { SpecEditor } from "@/components/SpecEditor";
import { SpecPdfPreview } from "@/components/SpecPdfPreview";
import { useConfirm, useShiftRange } from "@/components/ui";
import {
  disclaimerDraftToStore,
  disclaimerFieldValue,
} from "@/lib/commercial-terms";
import { parseEventDate } from "@/lib/dates";
import { createEditorUndo } from "@/lib/editor-undo";
import { isStatsLifecycle } from "@/lib/lifecycle";
import {
  autosaveDecision,
  createSerialQueue,
  planSaveRevision,
  quoteLeaveSaveDecision,
  QUOTE_CONTENT_CONFLICT_ERROR,
  readContentRevision,
} from "@/lib/quote-content-revision";
import {
  rangeFromWorkingDayIndexes,
  storedWorkingDayIndexes,
  zoneDurationDays,
} from "@/lib/quote-assignment-days";
import { moveBlockInGroups, reorderBlocksByDrop } from "@/lib/quote-block-groups";
import { calcByZones, calcDocument } from "@/lib/quote-calc";
import { quoteSheetShowsIdentity } from "@/lib/quote-sheet-chrome";
import { useReturnTo } from "@/lib/use-return-to";
import { readViewMemory, writeViewMemory } from "@/lib/view-memory";
import { defaultZonePricing, type ZonePricing } from "@/lib/zone-pricing";
import {
  fetchCatalogPrices,
  fetchKitParts,
  postSheetImport,
  type SheetImportChoice,
} from "@/components/quote-editor/api";
import {
  addCatalogItemToBlocks,
  addKitToBlocks,
  appendCustomLine,
  applyCatalogPrices,
  cloneBlocksTo,
  initialSheetTab,
  insertCatalogItemAt,
  insertZoneCopy,
  keyRange,
  moveZone,
  newId,
  pickedQty,
  priceRefreshTargets,
  quoteDocumentSignature,
  quoteFromTemplate,
  quoteMetaFromApi,
  quotePatchPayload,
  quoteSheetsFromApi,
  replaceZoneOrder,
  sectionBlock,
  sheetTabFallback,
  sheetTotals,
  sortedZoneBlocks,
  visibleEditorPaneTabs,
  zoneKitIds,
  type CustomLineKind,
  type QuoteApiData,
  type QuoteTemplateChoice,
} from "@/components/quote-editor/helpers";
import { LIFE_OPTS } from "@/components/quote-editor/lifecycle-options";
import { QuoteActionsSheet } from "@/components/quote-editor/QuoteActionsSheet";
import {
  QuoteCatalogPanel,
  QuoteEstimateLayout,
} from "@/components/quote-editor/QuoteCatalogPanel";
import { QuoteDialogs } from "@/components/quote-editor/QuoteDialogs";
import { QuoteDocsPane } from "@/components/quote-editor/QuoteDocsPane";
import { QuoteEditorHeader } from "@/components/quote-editor/QuoteEditorHeader";
import { QuoteHeaderActions } from "@/components/quote-editor/QuoteHeaderActions";
import { QuoteMainPane } from "@/components/quote-editor/QuoteMainPane";
import { QuoteStockNotice } from "@/components/quote-editor/QuoteStockNotice";
import { QuoteTeamPane } from "@/components/quote-editor/QuoteTeamPane";
import {
  QuoteDisclaimerField,
  QuoteTotalsBar,
} from "@/components/quote-editor/QuoteTotals";
import { QuoteZoneSchedule } from "@/components/quote-editor/QuoteZoneSchedule";
import { QuoteZoneSheet } from "@/components/quote-editor/QuoteZoneSheet";
import type {
  CalcLine,
  EditableBlock,
  KitPart,
  QuoteMeta,
  QuoteUndoSnap,
  StockIssue,
} from "@/components/quote-editor/types";
import { useCatalogWidth } from "@/components/quote-editor/use-catalog-width";
import { useEditorPane } from "@/components/quote-editor/use-editor-pane";
import {
  useClientContacts,
  useQuoteManagers,
  useTemplateNote,
} from "@/components/quote-editor/use-quote-lookups";
import { useQuoteHotkeys } from "@/components/quote-editor/use-quote-hotkeys";
import { useQuoteStock } from "@/components/quote-editor/use-quote-stock";

export function QuoteEditor({
  quoteId,
  isManager = false,
  canEditSpec = false,
  canEditBrief = false,
  canEditSchedule = false,
  canViewQuote = false,
  canManageAttachments = false,
  canCreateClient = false,
  canCreateVenue = false,
  initialZone = null,
  initialPane = null,
  importUnmatched = null,
}: {
  quoteId: string;
  isManager?: boolean;
  canEditSpec?: boolean;
  canEditBrief?: boolean;
  canEditSchedule?: boolean;
  canViewQuote?: boolean;
  canManageAttachments?: boolean;
  canCreateClient?: boolean;
  canCreateVenue?: boolean;
  initialZone?: string | null;
  initialPane?: string | null;
  importUnmatched?: number | null;
}) {
  const router = useRouter();
  const back = useReturnTo({
    href: "/quotes",
    label: isManager ? "Сметы" : "Мероприятия",
  });
  const confirm = useConfirm();
  const viewQuote = isManager || canViewQuote || canEditSpec;
  const editBrief = isManager || canEditBrief || canEditSpec;
  const editSchedule = isManager || canEditSchedule || canEditSpec;
  const canEditQuote = isManager;
  const canAutosave = canEditQuote || editBrief || editSchedule;
  const showHistory = isManager || canEditSpec;
  const isMobile = useIsMobile();

  const [meta, setMeta] = useState<QuoteMeta | null>(null);
  const [zones, setZones] = useState<ZoneTab[]>([]);
  const [blocks, setBlocks] = useState<EditableBlock[]>([]);
  const zoneMemoryKey = `quote.zone.${quoteId}`;
  // Память вкладок читаем при первом рендере: до загрузки сметы разметка
  // от неё не зависит, а на сервере память всегда пустая.
  const [activeTab, chooseTab] = useState<string>(
    () => (!initialZone && readViewMemory<string>(zoneMemoryKey)) || "summary",
  );
  const { editorPane, openedPanes, goToPane } = useEditorPane({
    quoteId,
    initialPane,
    isManager,
    viewQuote,
    isMobile,
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [contentConflict, setContentConflict] = useState(false);
  const [conflictDetail, setConflictDetail] = useState("");
  const [stockIssues, setStockIssues] = useState<StockIssue[]>([]);
  const [lineNotice, setLineNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [laborKey, setLaborKey] = useState(0);

  const [exportOpen, setExportOpen] = useState(false);
  const [sheetImportOpen, setSheetImportOpen] = useState(false);
  const [sheetImporting, setSheetImporting] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [fromTemplateOpen, setFromTemplateOpen] = useState(false);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [actionsSheetOpen, setActionsSheetOpen] = useState(false);
  const [paramsZoneId, setParamsZoneId] = useState<string | null>(null);
  const [copyZoneId, setCopyZoneId] = useState<string | null>(null);

  const catalogInSheet = isMobile;
  const [catalogSheetOpen, setCatalogSheetOpen] = useState(false);
  const { splitRef, catalogWidth, setCatalogWidthPersisted } = useCatalogWidth(
    !loading && editorPane === "quote",
  );
  const [customLineKind, setCustomLineKind] = useState<CustomLineKind>("rental");
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const applyRange = useShiftRange();
  const [kitsOpen, setKitsOpen] = useState(false);
  const [kitParts, setKitParts] = useState<Record<string, KitPart[]>>({});

  const quoteUndoRef = useRef(createEditorUndo<QuoteUndoSnap>());
  const quoteSnapRef = useRef<QuoteUndoSnap | null>(null);
  const specFlushRef = useRef<(() => Promise<boolean>) | null>(null);
  const specHeadRef = useRef<
    ((copiedSpecRevisionId: string, specRevisionId: string) => void) | null
  >(null);
  const contentRevisionRef = useRef(0);
  const savedSignatureRef = useRef<string | null>(null);
  const loadedQuoteIdRef = useRef<string | null>(null);
  const conflictRef = useRef(false);
  const savesInFlight = useRef(0);
  const saveQueueRef = useRef(createSerialQueue());
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistRef = useRef<
    ((snapshot: {
      meta: QuoteMeta;
      zones: ZoneTab[];
      blocks: EditableBlock[];
      signature: string;
    }) => Promise<boolean>) | null
  >(null);
  const canAutosaveRef = useRef(false);
  const canEditQuoteRef = useRef(false);
  const [openingCalculation, setOpeningCalculation] = useState(false);

  const managers = useQuoteManagers(isManager);
  const visibleContacts = useClientContacts(meta?.clientId, setMeta);
  const templateNote = useTemplateNote();

  useEffect(() => {
    let cancelled = false;
    loadedQuoteIdRef.current = null;
    savedSignatureRef.current = null;
    (async () => {
      const res = await fetch(`/api/quotes/${quoteId}`);
      if (cancelled) return;
      if (!res.ok) {
        setError(
          conflictRef.current
            ? "Не удалось загрузить смету с сервера"
            : "Смета не найдена",
        );
        setLoading(false);
        return;
      }
      const data: QuoteApiData = await res.json();
      if (cancelled) return;
      const nextMeta = quoteMetaFromApi(data);
      const sheets = quoteSheetsFromApi(data);
      contentRevisionRef.current = readContentRevision(data.contentRevision) ?? 0;
      savedSignatureRef.current = quoteDocumentSignature(
        nextMeta,
        sheets.zones,
        sheets.blocks,
        canEditQuote,
      );
      loadedQuoteIdRef.current = quoteId;
      conflictRef.current = false;
      setContentConflict(false);
      setConflictDetail("");
      setError("");
      setMeta(nextMeta);
      setZones(sheets.zones);
      setBlocks(sheets.blocks);
      if (reloadKey === 0) {
        chooseTab(
          initialSheetTab({
            initialZone,
            zones: sheets.zones,
            remembered: readViewMemory<string>(zoneMemoryKey),
          }),
        );
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [quoteId, reloadKey, initialZone, zoneMemoryKey, canEditQuote]);

  const loaded = meta !== null;
  useEffect(() => {
    if (loaded) writeViewMemory(zoneMemoryKey, activeTab);
  }, [loaded, activeTab, zoneMemoryKey]);

  const sheetFallback = sheetTabFallback(activeTab, zones);
  if (sheetFallback) chooseTab(sheetFallback);

  const zoneSummary = useMemo(() => {
    if (!meta) {
      return calcByZones([], [], true, 1, 10);
    }
    return calcByZones(
      zones,
      blocks,
      meta.cashless,
      meta.durationDays,
      meta.discountPercent,
      meta.cashlessPercent,
    );
  }, [zones, blocks, meta]);

  const activeZoneId = activeTab === "summary" ? null : activeTab;
  const insertZoneId = activeZoneId || zones[0]?.id || "";
  const insertZone = zones.find((z) => z.id === insertZoneId);
  const insertZoneSchedule = useMemo(() => {
    if (!meta) {
      return { date: "", durationDays: 1 };
    }
    const start = parseEventDate(meta.date);
    if (!start || !insertZone) {
      return { date: meta.date, durationDays: meta.durationDays };
    }
    return rangeFromWorkingDayIndexes(
      start,
      meta.durationDays,
      insertZone.workingDayIndexes ?? [],
    );
  }, [meta, insertZone]);

  const zoneBlocks = useMemo(
    () => (activeZoneId ? sortedZoneBlocks(blocks, activeZoneId) : []),
    [blocks, activeZoneId],
  );

  const zoneCalc = useMemo(() => {
    if (!meta) {
      return {
        blocks: [],
        sections: [],
        itemCount: 0,
        total: 0,
        totalCash: 0,
        totalCashless: 0,
      };
    }
    const sheet = zones.find((z) => z.id === activeZoneId);
    return calcDocument(
      zoneBlocks,
      meta.cashless,
      zoneDurationDays(activeZoneId, meta.durationDays, zones),
      meta.cashlessPercent,
      sheet?.pricing,
    );
  }, [zoneBlocks, meta, activeZoneId, zones]);

  const blockTotals = useMemo(
    () => sheetTotals(activeTab, zoneSummary, zones),
    [activeTab, zoneSummary, zones],
  );

  const calcByKey = useMemo(() => {
    const map = new Map<string, CalcLine>();
    zoneCalc.blocks.forEach((b, i) => {
      const key = zoneBlocks[i]?.key;
      if (key) map.set(key, b);
    });
    return map;
  }, [zoneCalc, zoneBlocks]);

  const { stockMap, neededByItem, neededByKit } = useQuoteStock(
    quoteId,
    meta,
    zones,
    blocks,
  );

  const persist = useCallback(
    async (snapshot: {
      meta: QuoteMeta;
      zones: ZoneTab[];
      blocks: EditableBlock[];
      signature: string;
    }): Promise<boolean> => {
      if (conflictRef.current) return false;
      if (savedSignatureRef.current === snapshot.signature) return true;
      if (
        canEditQuote &&
        isStatsLifecycle(snapshot.meta.lifecycle) &&
        !snapshot.meta.venueId
      ) {
        setError("Выберите площадку из справочника");
        if (savesInFlight.current === 0) setSaving(false);
        return false;
      }
      return saveQueueRef.current.enqueue(async () => {
        if (conflictRef.current) return false;
        if (savedSignatureRef.current === snapshot.signature) return true;
        const base = contentRevisionRef.current;
        savesInFlight.current += 1;
        setSaving(true);
        setError("");
        setStockIssues([]);
        try {
          const res = await fetch(`/api/quotes/${quoteId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(
              quotePatchPayload(
                snapshot.meta,
                snapshot.zones,
                snapshot.blocks,
                canEditQuote,
                base,
              ),
            ),
          });
          const data: unknown = await res.json().catch(() => ({}));
          const plan = planSaveRevision({
            status: res.status,
            body: data,
            base,
            conflictMessage: QUOTE_CONTENT_CONFLICT_ERROR,
            fallbackError: "Не удалось сохранить",
          });
          if (plan.kind === "conflict") {
            conflictRef.current = true;
            setContentConflict(true);
            setConflictDetail(plan.message);
            setError("Конфликт сохранения");
            return false;
          }
          if (plan.kind === "failed") {
            setError(plan.message);
            return false;
          }
          contentRevisionRef.current = plan.contentRevision;
          savedSignatureRef.current = snapshot.signature;
          setContentConflict(false);
          setConflictDetail("");
          // Нехватка склада не блокирует сохранение: смета уже записана,
          // остаётся предупреждение и субаренда. Тело ответа в поля
          // редактора не подставляем — там могут быть более новые правки.
          const issues =
            data &&
            typeof data === "object" &&
            "stockIssues" in data &&
            Array.isArray(data.stockIssues)
              ? data.stockIssues
              : [];
          setStockIssues(issues as StockIssue[]);
          setSavedAt(new Date().toLocaleTimeString("ru-RU"));
          return true;
        } catch {
          setError("Не удалось сохранить");
          return false;
        } finally {
          savesInFlight.current -= 1;
          if (savesInFlight.current === 0) setSaving(false);
        }
      });
    },
    [quoteId, canEditQuote],
  );

  useEffect(() => {
    if (!meta) return;
    const nextSignature = quoteDocumentSignature(
      meta,
      zones,
      blocks,
      canEditQuote,
    );
    const decision = autosaveDecision({
      canAutosave,
      loading,
      hasDocument: true,
      holdingLoad: loadedQuoteIdRef.current !== quoteId,
      blockedEmptyZones: canEditQuote && zones.length === 0,
      conflict: contentConflict || conflictRef.current,
      savedSignature: savedSignatureRef.current,
      nextSignature,
    });
    if (decision === "baseline") {
      savedSignatureRef.current = nextSignature;
      return;
    }
    if (decision !== "save") return;
    const snapshot = { meta, zones, blocks, signature: nextSignature };
    const timer = setTimeout(() => {
      if (autosaveTimerRef.current === timer) autosaveTimerRef.current = null;
      void persist(snapshot);
    }, 800);
    autosaveTimerRef.current = timer;
    return () => {
      clearTimeout(timer);
      if (autosaveTimerRef.current === timer) autosaveTimerRef.current = null;
    };
  }, [
    canAutosave,
    canEditQuote,
    meta,
    zones,
    blocks,
    loading,
    persist,
    quoteId,
    contentConflict,
  ]);

  useLayoutEffect(() => {
    quoteSnapRef.current = meta ? { meta, zones, blocks, activeTab } : null;
    persistRef.current = persist;
    canAutosaveRef.current = canAutosave;
    canEditQuoteRef.current = canEditQuote;
  });

  function rememberQuote(gesture?: string) {
    const snap = quoteSnapRef.current;
    if (!snap) return;
    quoteUndoRef.current.capture(snap, gesture);
  }

  function undoQuote() {
    const prev = quoteUndoRef.current.undo();
    if (!prev) return false;
    setMeta(prev.meta);
    setZones(prev.zones);
    setBlocks(prev.blocks);
    chooseTab(prev.activeTab);
    return true;
  }

  useQuoteHotkeys({
    quotePane: editorPane === "quote" || editorPane === "main",
    canEditQuote,
    exportOpen,
    templateOpen,
    fromTemplateOpen,
    duplicateOpen,
    deleteOpen,
    onUndo: undoQuote,
  });

  function patchMeta(
    recipe: (prev: QuoteMeta) => QuoteMeta,
    gesture?: string,
  ) {
    rememberQuote(gesture);
    setMeta((prev) => (prev ? recipe(prev) : prev));
  }

  function updateMeta<K extends keyof QuoteMeta>(key: K, value: QuoteMeta[K]) {
    patchMeta((prev) => ({ ...prev, [key]: value }), `meta:${String(key)}`);
  }

  function commitDisclaimer(value: string) {
    updateMeta("estimateDisclaimer", disclaimerDraftToStore(value, templateNote));
  }

  async function saveNow() {
    if (!meta || conflictRef.current) return;
    await persist({
      meta,
      zones,
      blocks,
      signature: quoteDocumentSignature(meta, zones, blocks, canEditQuote),
    });
  }

  async function flushQuoteBeforeLeave(): Promise<boolean> {
    if (autosaveTimerRef.current != null) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      await saveQueueRef.current.idle();
      const snap = quoteSnapRef.current;
      if (!snap) return false;
      const signature = quoteDocumentSignature(
        snap.meta,
        snap.zones,
        snap.blocks,
        canEditQuoteRef.current,
      );
      const decision = quoteLeaveSaveDecision({
        canAutosave: canAutosaveRef.current,
        conflict: conflictRef.current,
        savedSignature: savedSignatureRef.current,
        nextSignature: signature,
      });
      if (decision === "stay") return false;
      if (decision === "skip") return true;
      const persistNow = persistRef.current;
      if (!persistNow) return false;
      try {
        const ok = await persistNow({
          meta: snap.meta,
          zones: snap.zones,
          blocks: snap.blocks,
          signature,
        });
        if (!ok) return false;
      } catch {
        setError("Не удалось сохранить");
        return false;
      }
    }
    const snap = quoteSnapRef.current;
    if (!snap) return false;
    return (
      quoteLeaveSaveDecision({
        canAutosave: canAutosaveRef.current,
        conflict: conflictRef.current,
        savedSignature: savedSignatureRef.current,
        nextSignature: quoteDocumentSignature(
          snap.meta,
          snap.zones,
          snap.blocks,
          canEditQuoteRef.current,
        ),
      }) === "skip"
    );
  }

  async function openCalculation() {
    if (openingCalculation) return;
    setOpeningCalculation(true);
    try {
      const ok = await flushQuoteBeforeLeave();
      if (!ok) return;
      const href = meta ? `/calculations/${quoteId}` : null;
      if (!href) return;
      router.push(href);
    } finally {
      setOpeningCalculation(false);
    }
  }

  function reloadServerVersion() {
    conflictRef.current = true;
    setLoading(true);
    setReloadKey((key) => key + 1);
  }

  async function applyTemplateCanvas(template: QuoteTemplateChoice) {
    if (!meta) return;
    rememberQuote();
    const next = quoteFromTemplate(template, meta);
    setMeta(next.meta);
    setZones(next.zones);
    setBlocks(next.blocks);
    chooseTab(
      quoteSheetShowsIdentity(next.zones.length) ? "summary" : next.zones[0].id,
    );
    goToPane("quote");
    await persist({
      meta: next.meta,
      zones: next.zones,
      blocks: next.blocks,
      signature: quoteDocumentSignature(
        next.meta,
        next.zones,
        next.blocks,
        canEditQuote,
      ),
    });
  }

  async function deleteQuote() {
    setDeleting(true);
    setError("");
    try {
      const res = await fetch(`/api/quotes/${quoteId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(
          typeof data.error === "string" ? data.error : "Не удалось удалить",
        );
        setDeleteOpen(false);
        return;
      }
      router.push("/quotes");
    } catch {
      setError("Не удалось удалить");
      setDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  function updateBlock(key: string, patch: Partial<EditableBlock>) {
    const fields = Object.keys(patch).sort().join(",");
    rememberQuote(`block:${key}:${fields}`);
    setBlocks((prev) =>
      prev.map((b) => (b.key === key ? { ...b, ...patch } : b)),
    );
  }

  function removeBlock(key: string) {
    rememberQuote();
    setBlocks((prev) => prev.filter((b) => b.key !== key));
  }

  function applyZoneOrder(nextZoneBlocks: EditableBlock[]) {
    const zoneId = activeZoneId;
    if (!zoneId) return;
    rememberQuote();
    setBlocks((prev) => replaceZoneOrder(prev, zoneId, nextZoneBlocks));
  }

  function dropBlock(fromKey: string, toKey: string) {
    if (!activeZoneId || fromKey === toKey) return;
    const next = reorderBlocksByDrop(
      sortedZoneBlocks(blocks, activeZoneId),
      fromKey,
      toKey,
    );
    if (next) applyZoneOrder(next);
  }

  /** Перемещение стрелками — мобильная замена drag, который спорит со скроллом. */
  function moveBlock(key: string, dir: -1 | 1) {
    if (!activeZoneId) return;
    const next = moveBlockInGroups(sortedZoneBlocks(blocks, activeZoneId), key, dir);
    if (next) applyZoneOrder(next);
  }

  function requireZone(): string | null {
    if (activeZoneId) return activeZoneId;
    if (zones[0]) {
      chooseTab(zones[0].id);
      return zones[0].id;
    }
    return null;
  }

  function addSection() {
    const zoneId = requireZone();
    if (!zoneId) return;
    rememberQuote();
    setBlocks((prev) => [...prev, sectionBlock(zoneId, prev.length)]);
  }

  function addCustomItem() {
    const zoneId = requireZone();
    if (!zoneId) return;
    rememberQuote();
    setBlocks((prev) => appendCustomLine(prev, customLineKind, zoneId));
  }

  function addFromCatalog(item: PickedCatalogItem, qty = 1) {
    const zoneId = requireZone();
    if (!zoneId) return;
    const addQty = pickedQty(qty);
    rememberQuote();
    setLineNotice("");
    setBlocks((prev) => {
      const next = addCatalogItemToBlocks(prev, item, zoneId, addQty, zones);
      if (next.notice) setLineNotice(next.notice);
      return next.blocks;
    });
  }

  function addFromKit(kit: PickedKit, qty = 1) {
    const zoneId = requireZone();
    if (!zoneId) return;
    const addQty = pickedQty(qty);
    rememberQuote();
    setLineNotice("");
    setBlocks((prev) => addKitToBlocks(prev, kit, zoneId, addQty));
  }

  function replaceBlockFromCatalog(key: string, item: PickedCatalogItem) {
    updateBlock(key, {
      type: "ITEM",
      name: item.name,
      catalogItemId: item.id,
      kitId: null,
    });
    setLineNotice(
      `Позиция заменена на «${item.name}», количество и расчёт сохранены`,
    );
  }

  function insertFromCatalogAt(index: number, item: PickedCatalogItem, qty = 1) {
    const zoneId = requireZone();
    if (!zoneId) return;
    const addQty = pickedQty(qty);
    rememberQuote();
    setLineNotice("");
    setBlocks((prev) => insertCatalogItemAt(prev, zoneId, index, item, addQty));
  }

  function addZone() {
    const id = newId();
    const name = prompt("Название зоны", `Зона ${zones.length + 1}`);
    if (!name?.trim()) return;
    rememberQuote();
    setZones((prev) => [
      ...prev,
      {
        id,
        name: name.trim(),
        sortOrder: prev.length,
        active: true,
        workingDayIndexes: [],
        pricing: defaultZonePricing(),
      },
    ]);
    chooseTab(id);
  }

  function renameZone(id: string, name: string) {
    rememberQuote(`zone:${id}:name`);
    setZones((prev) => prev.map((z) => (z.id === id ? { ...z, name } : z)));
  }

  function setZoneWorkingDays(zoneId: string, workingDayIndexes: number[]) {
    rememberQuote();
    setZones((prev) =>
      prev.map((z) => (z.id === zoneId ? { ...z, workingDayIndexes } : z)),
    );
  }

  async function saveZoneWorkingDays(zoneId: string, indexes: number[]) {
    if (!meta) return;
    const next = storedWorkingDayIndexes(indexes, meta.durationDays);
    setZoneWorkingDays(zoneId, next);
    await fetch(`/api/quotes/${quoteId}/zones/${zoneId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workingDayIndexes: next }),
    });
  }

  function toggleZoneActive(id: string) {
    rememberQuote();
    setZones((prev) =>
      prev.map((z) => (z.id === id ? { ...z, active: z.active === false } : z)),
    );
  }

  async function deleteZone(id: string) {
    if (zones.length <= 1) return;
    const count = blocks.filter((b) => b.zoneId === id).length;
    const name = zones.find((z) => z.id === id)?.name || "лист";
    const ok = await confirm({
      title:
        count > 0
          ? `Удалить лист «${name}» вместе с позициями (${count})?`
          : `Удалить лист «${name}»?`,
      confirmLabel: "Удалить",
      tone: "danger",
    });
    if (!ok) return;
    rememberQuote();
    setBlocks((prev) => prev.filter((b) => b.zoneId !== id));
    setZones((prev) => prev.filter((z) => z.id !== id));
    setSelectedKeys(new Set());
    if (activeTab === id) {
      chooseTab(zones.find((z) => z.id !== id)?.id || "summary");
    }
  }

  function copyZone(id: string) {
    const zone = zones.find((z) => z.id === id);
    if (!zone) return;
    const nextId = newId();
    rememberQuote();
    setZones((prev) => insertZoneCopy(prev, zone, nextId));
    setBlocks((prev) => cloneBlocksTo(prev, (b) => b.zoneId === id, nextId));
    chooseTab(nextId);
  }

  function reorderZone(id: string, dir: -1 | 1) {
    rememberQuote();
    setZones((prev) => moveZone(prev, id, dir));
  }

  function saveZonePricing(id: string, pricing: ZonePricing) {
    rememberQuote(`zone:${id}:pricing`);
    setZones((prev) => prev.map((z) => (z.id === id ? { ...z, pricing } : z)));
    setParamsZoneId(null);
  }

  function toggleSelected(key: string, shiftKey = false) {
    setSelectedKeys((prev) =>
      applyRange(
        zoneBlocks.map((block) => block.key),
        prev,
        key,
        shiftKey,
      ),
    );
  }

  function selectRange(fromId: string, toId: string) {
    const next = keyRange(
      zoneBlocks.map((block) => block.key),
      fromId,
      toId,
    );
    if (next) setSelectedKeys(next);
  }

  function copySelected(zoneId: string, targetZoneId: string) {
    if (selectedKeys.size === 0) return;
    rememberQuote();
    setBlocks((prev) =>
      cloneBlocksTo(
        prev,
        (b) => b.zoneId === zoneId && selectedKeys.has(b.key),
        targetZoneId,
      ),
    );
    setLineNotice("Выделенные строки скопированы");
  }

  function moveSelected(zoneId: string, targetZoneId: string) {
    if (selectedKeys.size === 0 || zoneId === targetZoneId) return;
    rememberQuote();
    setBlocks((prev) =>
      prev.map((b) =>
        b.zoneId === zoneId && selectedKeys.has(b.key)
          ? { ...b, zoneId: targetZoneId }
          : b,
      ),
    );
    setSelectedKeys(new Set());
    setLineNotice("Выделенные строки перенесены");
  }

  function deleteSelected(zoneId: string) {
    if (selectedKeys.size === 0) return;
    rememberQuote();
    setBlocks((prev) =>
      prev.filter((b) => !(b.zoneId === zoneId && selectedKeys.has(b.key))),
    );
    setSelectedKeys(new Set());
  }

  async function importIntoQuote(choice: SheetImportChoice) {
    if (!choice.file) return;
    setSheetImporting(true);
    setLineNotice("");
    const { ok, data } = await postSheetImport(quoteId, {
      ...choice,
      file: choice.file,
    });
    setSheetImporting(false);
    if (!ok) {
      setLineNotice(data.error || "Не удалось импортировать");
      return;
    }
    const warning = (data.warnings ?? []).filter(Boolean).join(" ");
    setLineNotice(warning || "Смета импортирована");
    setSheetImportOpen(false);
    setSelectedKeys(new Set());
    setReloadKey((value) => value + 1);
  }

  async function refreshZonePrices(zoneId: string, only?: Set<string>) {
    const { itemIds, kitIds } = priceRefreshTargets(blocks, zoneId, only);
    if (itemIds.length === 0 && kitIds.length === 0) {
      setLineNotice("В листе нет позиций из каталога");
      return;
    }
    const prices = await fetchCatalogPrices(itemIds, kitIds);
    const result = applyCatalogPrices(
      blocks,
      zoneId,
      only,
      prices.itemPrices,
      prices.kitPrices,
    );
    if (result.updated === 0) {
      setLineNotice("В каталоге нет новых цен для этих позиций");
      return;
    }
    rememberQuote();
    setBlocks(result.blocks);
    setLineNotice(
      result.updated === 1
        ? "Цена обновлена: 1 позиция"
        : `Цены обновлены: ${result.updated}`,
    );
  }

  async function setKitContents(zoneId: string, open: boolean) {
    if (!open) {
      setKitsOpen(false);
      return;
    }
    const ids = zoneKitIds(blocks, zoneId);
    if (ids.length === 0) {
      setLineNotice("В листе нет комплектов");
      setKitsOpen(false);
      return;
    }
    const entries = await Promise.all(
      ids.map(
        async (id) =>
          [id, kitParts[id] ? kitParts[id] : await fetchKitParts(id)] as const,
      ),
    );
    setKitParts((prev) => {
      const next = { ...prev };
      for (const [id, parts] of entries) next[id] = [...parts];
      return next;
    });
    setKitsOpen(true);
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 text-[var(--muted)]">
        Загрузка сметы…
      </div>
    );
  }

  if (!meta) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 text-[var(--danger)]">
        {error || "Ошибка"}
      </div>
    );
  }

  const activeZone = zones.find((z) => z.id === activeTab);
  const showSheetIdentity = quoteSheetShowsIdentity(zones.length);
  const managerCalendarOwners =
    managers.find((m) => m.id === meta.ownerId)?.owners ?? [];

  return (
    <div className="flex w-full min-w-0 flex-col gap-2 px-2 py-2 md:min-h-[calc(100dvh-var(--app-topbar-height))] md:gap-3 md:px-3 md:py-3">
      <QuoteEditorHeader
        isManager={isManager}
        proposalNumber={meta.proposalNumber}
        eventName={meta.eventName}
        onProposalNumberChange={(value) => updateMeta("proposalNumber", value)}
        onEventNameChange={(value) => updateMeta("eventName", value)}
        onBack={back.go}
        backLabel={back.label}
        saving={saving}
        savedAt={savedAt}
        error={error}
        importUnmatched={importUnmatched}
        tabs={visibleEditorPaneTabs({ viewQuote, isManager, isMobile, showHistory })}
        activePane={editorPane}
        onSelectPane={goToPane}
        actions={
          isManager ? (
            <QuoteHeaderActions
              quoteId={quoteId}
              meta={meta}
              zones={zones}
              blocks={blocks}
              managers={managers}
              visibleContacts={visibleContacts}
              itemCount={zoneSummary.itemCount}
              saving={saving}
              deleting={deleting}
              exportOpen={exportOpen}
              onToggleExport={() => setExportOpen((open) => !open)}
              onCloseExport={() => setExportOpen(false)}
              sheetImportOpen={sheetImportOpen}
              sheetImporting={sheetImporting}
              onOpenImport={() => setSheetImportOpen(true)}
              onCloseImport={() => {
                if (!sheetImporting) setSheetImportOpen(false);
              }}
              onImport={(choice) => void importIntoQuote(choice)}
              onOpenActions={() => setActionsSheetOpen(true)}
              onDuplicate={() => setDuplicateOpen(true)}
              onSaveTemplate={() => setTemplateOpen(true)}
              onFromTemplate={() => setFromTemplateOpen(true)}
              onSave={() => void saveNow()}
              onDelete={() => setDeleteOpen(true)}
              onOpenCalculation={() => void openCalculation()}
              openingCalculation={openingCalculation}
            />
          ) : null
        }
      />

      {contentConflict ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-[var(--line)] bg-[var(--panel-muted)] px-4 py-2 text-sm"
        >
          <p className="min-w-0 flex-1">
            {conflictDetail || QUOTE_CONTENT_CONFLICT_ERROR}
          </p>
          <button
            type="button"
            className="shrink-0 text-sm text-[var(--accent-deep)]"
            onClick={reloadServerVersion}
          >
            Загрузить с сервера
          </button>
        </div>
      ) : null}

      <QuoteStockNotice issues={stockIssues} />
      {lineNotice ? (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--panel-muted)] px-4 py-2 text-sm">
          {lineNotice}
        </div>
      ) : null}

      {editorPane === "main" ? (
        <QuoteMainPane
          quoteId={quoteId}
          meta={meta}
          patchMeta={patchMeta}
          updateMeta={updateMeta}
          isManager={isManager}
          editSchedule={editSchedule}
          editBrief={editBrief}
          canManageAttachments={canManageAttachments}
          canCreateClient={canCreateClient}
          canCreateVenue={canCreateVenue}
          managers={managers}
          managerCalendarOwners={managerCalendarOwners}
          visibleContacts={visibleContacts}
        />
      ) : null}

      {editorPane === "team" ? (
        <QuoteTeamPane
          quoteId={quoteId}
          canEdit={showHistory}
          zones={zones}
          durationDays={meta.durationDays}
          eventDate={meta.date}
          onZoneWorkingDaysChange={setZoneWorkingDays}
          onChanged={() => setLaborKey((k) => k + 1)}
        />
      ) : null}

      {editorPane === "quote" ? (
        <QuoteEstimateLayout
          splitRef={splitRef}
          width={catalogWidth}
          catalog={
            isManager ? (
              <QuoteCatalogPanel
                inSheet={catalogInSheet}
                sheetOpen={catalogSheetOpen}
                onCloseSheet={() => setCatalogSheetOpen(false)}
                splitRef={splitRef}
                width={catalogWidth}
                onWidth={setCatalogWidthPersisted}
                sidebar={{
                  onPickItem: addFromCatalog,
                  onPickKit: addFromKit,
                  eventDate: insertZoneSchedule.date || meta.date,
                  durationDays: insertZoneSchedule.durationDays,
                  zoneName: insertZone?.name || "",
                  currentQtyByItem: neededByItem,
                  currentQtyByKit: neededByKit,
                }}
              />
            ) : null
          }
        >
          <QuoteZoneTabs
            zones={zones}
            activeId={activeTab}
            onSelect={chooseTab}
            onAdd={addZone}
            onRename={renameZone}
            onDelete={deleteZone}
            onToggleActive={toggleZoneActive}
            onCopy={copyZone}
            onCopyTo={setCopyZoneId}
            onOpenParams={setParamsZoneId}
            onReorder={reorderZone}
            onRefreshPrices={(id) => void refreshZonePrices(id)}
            onCopySelected={copySelected}
            onDeleteSelected={deleteSelected}
            onMoveSelected={moveSelected}
            onRefreshSelected={(id) => void refreshZonePrices(id, selectedKeys)}
            onShowKitContents={(zoneId, open) => void setKitContents(zoneId, open)}
            kitContentsOpen={kitsOpen}
            selectedCount={selectedKeys.size}
            canEdit={isManager}
            showSummary={showSheetIdentity}
            showNames={showSheetIdentity}
            eventDate={meta.date}
            durationDays={meta.durationDays}
          />
          <QuoteZoneSchedule
            activeTab={activeTab}
            zone={activeZone}
            isManager={isManager}
            eventDate={meta.date}
            durationDays={meta.durationDays}
            onSaveWorkingDays={(zoneId, indexes) =>
              void saveZoneWorkingDays(zoneId, indexes)
            }
          />

          {activeTab === "summary" ? (
            <QuoteSummary
              quoteId={quoteId}
              summary={zoneSummary}
              discountPercent={meta.discountPercent}
              onDiscountPercentChange={(v) => updateMeta("discountPercent", v)}
              cashlessPercent={meta.cashlessPercent}
              onCashlessPercentChange={(v) => updateMeta("cashlessPercent", v)}
              cashless={meta.cashless}
              canEdit={isManager}
              laborKey={laborKey}
            />
          ) : (
            <QuoteZoneSheet
              zoneActive={activeZone?.active !== false}
              isManager={isManager}
              canEditQuote={canEditQuote}
              blocks={zoneBlocks}
              calcByKey={calcByKey}
              sections={zoneCalc.sections}
              stockMap={stockMap}
              neededByItem={neededByItem}
              cashless={meta.cashless}
              selectedKeys={selectedKeys}
              onToggleSelected={toggleSelected}
              onSelectRange={selectRange}
              kitsOpen={kitsOpen}
              kitParts={kitParts}
              ops={{
                onUpdate: updateBlock,
                onRemove: removeBlock,
                onDropBlock: dropBlock,
                onReplaceFromCatalog: replaceBlockFromCatalog,
                onInsertFromCatalogAt: insertFromCatalogAt,
                onAddFromCatalog: addFromCatalog,
              }}
              onMoveBlock={moveBlock}
              addLine={{
                catalogInSheet,
                onOpenCatalog: () => setCatalogSheetOpen(true),
                onAddSection: addSection,
                onAddItem: addCustomItem,
                lineKind: customLineKind,
                onLineKindChange: setCustomLineKind,
              }}
            />
          )}

          <QuoteTotalsBar
            sheet={blockTotals}
            quote={zoneSummary}
            showSheetName={showSheetIdentity}
            cashless={meta.cashless}
            lifecycleLabel={LIFE_OPTS.find((x) => x.value === meta.lifecycle)?.label}
          />
          <QuoteDisclaimerField
            value={disclaimerFieldValue(meta.estimateDisclaimer, templateNote)}
            editable={isManager}
            canReset={isManager && Boolean(meta.estimateDisclaimer.trim())}
            onChange={commitDisclaimer}
            onReset={() => updateMeta("estimateDisclaimer", "")}
          />
        </QuoteEstimateLayout>
      ) : null}

      {openedPanes.has("spec") ? (
        <div className={editorPane === "spec" ? "" : "hidden"}>
          {canEditSpec ? (
            <SpecEditor
              key={reloadKey}
              quoteId={quoteId}
              isManager={isManager}
              embedded
              hotkeys={editorPane === "spec"}
              flushRef={specFlushRef}
              headRef={specHeadRef}
            />
          ) : (
            <SpecPdfPreview quoteId={quoteId} />
          )}
        </div>
      ) : null}

      {openedPanes.has("history") && showHistory && !isMobile ? (
        <div className={editorPane === "history" ? "" : "hidden"}>
          <QuoteHistoryPanel
            quoteId={quoteId}
            contentRevision={() => contentRevisionRef.current}
            onRestored={() => setReloadKey((k) => k + 1)}
            onSpecHead={(copied, next) => specHeadRef.current?.(copied, next)}
            onBeforeQuoteSnapshot={async () => {
              if (!isManager) return true;
              if (!meta) return false;
              return persist({
                meta,
                zones,
                blocks,
                signature: quoteDocumentSignature(
                  meta,
                  zones,
                  blocks,
                  canEditQuote,
                ),
              });
            }}
            onBeforeSpecSnapshot={async () => {
              if (specFlushRef.current) return specFlushRef.current();
              return true;
            }}
          />
        </div>
      ) : null}

      {openedPanes.has("docs") && !isMobile ? (
        <div className={editorPane === "docs" ? "" : "hidden"}>
          <QuoteDocsPane
            quoteId={quoteId}
            meta={meta}
            zones={zones}
            blocks={blocks}
            amount={zoneSummary.payable}
            canEdit={isManager}
            managers={managers}
            visibleContacts={visibleContacts}
            templateNote={templateNote}
            patchMeta={patchMeta}
            onEstimateDisclaimerChange={commitDisclaimer}
          />
        </div>
      ) : null}

      {isManager ? (
        <QuoteActionsSheet
          open={actionsSheetOpen}
          onClose={() => setActionsSheetOpen(false)}
          proposalNumber={meta.proposalNumber}
          saving={saving}
          deleting={deleting}
          onSave={() => void saveNow()}
          onDuplicate={() => setDuplicateOpen(true)}
          onSaveTemplate={() => setTemplateOpen(true)}
          onFromTemplate={() => setFromTemplateOpen(true)}
          onDelete={() => setDeleteOpen(true)}
        />
      ) : null}

      <QuoteDialogs
        quoteId={quoteId}
        meta={meta}
        zones={zones}
        blocks={blocks}
        isManager={isManager}
        managers={managers}
        paramsZoneId={paramsZoneId}
        onCloseParams={() => setParamsZoneId(null)}
        onSavePricing={saveZonePricing}
        copyZoneId={copyZoneId}
        onCloseCopy={() => setCopyZoneId(null)}
        onCopied={(message) => setLineNotice(message)}
        templateOpen={templateOpen}
        onCloseTemplate={() => setTemplateOpen(false)}
        fromTemplateOpen={fromTemplateOpen}
        onCloseFromTemplate={() => setFromTemplateOpen(false)}
        onApplyTemplate={applyTemplateCanvas}
        duplicateOpen={duplicateOpen}
        onCloseDuplicate={() => setDuplicateOpen(false)}
        onDuplicated={(id) => {
          setDuplicateOpen(false);
          router.push(`/quotes/${id}`);
        }}
        deleteOpen={deleteOpen}
        deleting={deleting}
        onConfirmDelete={() => void deleteQuote()}
        onCancelDelete={() => {
          if (!deleting) setDeleteOpen(false);
        }}
      />
    </div>
  );
}
