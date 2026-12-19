"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  CALCULATION_CONFLICT_ERROR,
  calculationPatchBody,
  calculationSaveIsCurrent,
  planCalculationSave,
  readCalculationRevision,
  revisionAfterSave,
} from "@/lib/calculation-revision";
import {
  CALC_AUTOSAVE_MS,
  calcAnyDirty,
  calcDirtyPatch,
  calcLinesSaveBlock,
  calcSavableDirty,
  calcSliceUnchanged,
  emptyCalcDirty,
  type CalcAutosaveSlice,
} from "@/lib/calculation-autosave";
import { createSerialQueue } from "@/lib/quote-content-revision";
import { fetchCalculation, patchCalculation } from "./api";
import {
  buildSaveBody,
  draftFromPayload,
  mergeDraftAfterSave,
} from "./payload";
import type {
  AssignmentRow,
  CalculationPatch,
  CalculationPayload,
  EstimateBlock,
  ExpenseRow,
  LineRow,
  ShareRow,
} from "./types";

type Slice = CalcAutosaveSlice;

function isCalculationPayload(value: unknown): value is CalculationPayload {
  if (!value || typeof value !== "object") return false;
  const record = value as { id?: unknown; calculation?: unknown };
  return (
    typeof record.id === "string" &&
    !!record.calculation &&
    typeof record.calculation === "object"
  );
}

/** Ответ API калькуляции и его редактируемые срезы; загрузка и автосохранение. */
export function useCalculation(quoteId: string) {
  const [data, setData] = useState<CalculationPayload | null>(null);
  const [shares, setSharesState] = useState<ShareRow[]>([]);
  const [sharesCustom, setSharesCustomState] = useState(false);
  const [expenses, setExpensesState] = useState<ExpenseRow[]>([]);
  const [lines, setLinesState] = useState<LineRow[]>([]);
  const [estimateBlocks, setEstimateBlocks] = useState<EstimateBlock[]>([]);
  const [assignments, setAssignmentsState] = useState<AssignmentRow[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [conflictDetail, setConflictDetail] = useState("");
  const [dirty, setDirty] = useState(false);

  const revisionRef = useRef(0);
  const loadGeneration = useRef(0);
  const appliedGeneration = useRef(0);
  const conflictRef = useRef(false);
  const savesInFlight = useRef(0);
  const saveQueueRef = useRef(createSerialQueue());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedRef = useRef(false);
  const dirtyRef = useRef(emptyCalcDirty());
  const sliceEpochRef = useRef<Record<Slice, number>>({
    shares: 0,
    expenses: 0,
    lines: 0,
    assignments: 0,
  });
  const draftRef = useRef({
    sharesCustom,
    shares,
    expenses,
    lines,
    assignments,
  });
  useEffect(() => {
    draftRef.current = { sharesCustom, shares, expenses, lines, assignments };
  }, [sharesCustom, shares, expenses, lines, assignments]);

  const markDirty = useCallback((slice: Slice) => {
    if (!loadedRef.current) return;
    dirtyRef.current[slice] = true;
    sliceEpochRef.current[slice] += 1;
    setDirty(true);
  }, []);

  const setShares = useCallback<Dispatch<SetStateAction<ShareRow[]>>>((value) => {
    markDirty("shares");
    setSharesState((prev) => {
      const next = typeof value === "function" ? value(prev) : value;
      draftRef.current = { ...draftRef.current, shares: next };
      return next;
    });
  }, [markDirty]);
  const setSharesCustom = useCallback<Dispatch<SetStateAction<boolean>>>((value) => {
    markDirty("shares");
    setSharesCustomState((prev) => {
      const next = typeof value === "function" ? value(prev) : value;
      draftRef.current = { ...draftRef.current, sharesCustom: next };
      return next;
    });
  }, [markDirty]);
  const setExpenses = useCallback<Dispatch<SetStateAction<ExpenseRow[]>>>((value) => {
    markDirty("expenses");
    setExpensesState((prev) => {
      const next = typeof value === "function" ? value(prev) : value;
      draftRef.current = { ...draftRef.current, expenses: next };
      return next;
    });
  }, [markDirty]);
  const setLines = useCallback<Dispatch<SetStateAction<LineRow[]>>>((value) => {
    markDirty("lines");
    setLinesState((prev) => {
      const next = typeof value === "function" ? value(prev) : value;
      draftRef.current = { ...draftRef.current, lines: next };
      return next;
    });
  }, [markDirty]);
  const setAssignments = useCallback<Dispatch<SetStateAction<AssignmentRow[]>>>(
    (value) => {
      markDirty("assignments");
      setAssignmentsState((prev) => {
        const next = typeof value === "function" ? value(prev) : value;
        draftRef.current = { ...draftRef.current, assignments: next };
        return next;
      });
    },
    [markDirty],
  );

  const apply = useCallback((json: CalculationPayload, patch?: CalculationPatch) => {
    revisionRef.current = readCalculationRevision(json.baseCalculationRevision) ?? 0;
    const incoming = draftFromPayload(json);
    const merged = mergeDraftAfterSave(draftRef.current, incoming, patch);
    setData(json);
    setSharesCustomState(merged.sharesCustom);
    setSharesState(merged.shares);
    setExpensesState(merged.expenses);
    setLinesState(merged.lines);
    setAssignmentsState(merged.assignments);
    setEstimateBlocks(incoming.estimateBlocks);
    draftRef.current = {
      sharesCustom: merged.sharesCustom,
      shares: merged.shares,
      expenses: merged.expenses,
      lines: merged.lines,
      assignments: merged.assignments,
    };
  }, []);

  useEffect(() => {
    const generation = ++loadGeneration.current;
    let cancelled = false;
    loadedRef.current = false;
    void fetchCalculation(quoteId).then((json) => {
      if (cancelled || loadGeneration.current !== generation) return;
      conflictRef.current = false;
      setConflict(false);
      setConflictDetail("");
      dirtyRef.current = emptyCalcDirty();
      setDirty(false);
      if (!json) {
        setError("Не удалось загрузить");
        return;
      }
      setError("");
      apply(json);
      appliedGeneration.current = generation;
      loadedRef.current = true;
    });
    return () => {
      cancelled = true;
    };
  }, [quoteId, apply]);

  function screenIsCurrent(appliedAtSend: number, requestedAtSend: number) {
    return calculationSaveIsCurrent({
      appliedAtSend,
      appliedNow: appliedGeneration.current,
      requestedAtSend,
      requestedNow: loadGeneration.current,
      conflict: conflictRef.current,
    });
  }

  const savePatch = useCallback(async (
    next: CalculationPatch,
    opts?: { keepalive?: boolean },
  ) => {
    if (conflictRef.current) return false;
    const appliedAtSend = appliedGeneration.current;
    const requestedAtSend = loadGeneration.current;
    const epochsAtSend = { ...sliceEpochRef.current };
    const current = draftRef.current;
    savesInFlight.current += 1;
    setSaving(true);
    let ok = false;
    try {
      await saveQueueRef.current.enqueue(async () => {
        if (!screenIsCurrent(appliedAtSend, requestedAtSend)) return;
        const base = revisionRef.current;
        setError("");
        let status = 0;
        let responseBody: unknown = null;
        try {
          const result = await patchCalculation(
            quoteId,
            calculationPatchBody(buildSaveBody(next, current), base),
            opts,
          );
          status = result.status;
          responseBody = result.body;
        } catch {
          if (!screenIsCurrent(appliedAtSend, requestedAtSend)) return;
          setError("Не удалось сохранить");
          return;
        }
        if (!screenIsCurrent(appliedAtSend, requestedAtSend)) return;
        const plan = planCalculationSave({
          status,
          body: responseBody,
          base,
          epochAtSend: 0,
          epochNow: 0,
          conflictMessage: CALCULATION_CONFLICT_ERROR,
          fallbackError: "Не удалось сохранить",
        });
        if (plan.kind === "conflict") {
          conflictRef.current = true;
          setConflict(true);
          setConflictDetail(plan.message);
          return;
        }
        if (plan.kind === "failed") {
          setError(plan.message);
          return;
        }
        revisionRef.current = revisionAfterSave(base, plan);
        const applyPatch: CalculationPatch = {};
        if (
          (next.sharesCustom !== undefined || next.shares !== undefined) &&
          calcSliceUnchanged(epochsAtSend.shares, sliceEpochRef.current.shares)
        ) {
          applyPatch.sharesCustom = next.sharesCustom;
          applyPatch.shares = next.shares;
          dirtyRef.current.shares = false;
        }
        if (
          next.expenses !== undefined &&
          calcSliceUnchanged(epochsAtSend.expenses, sliceEpochRef.current.expenses)
        ) {
          applyPatch.expenses = next.expenses;
          dirtyRef.current.expenses = false;
        }
        if (
          next.lines !== undefined &&
          calcSliceUnchanged(epochsAtSend.lines, sliceEpochRef.current.lines)
        ) {
          applyPatch.lines = next.lines;
          dirtyRef.current.lines = Boolean(
            calcLinesSaveBlock(draftRef.current.lines),
          );
        }
        if (
          next.assignments !== undefined &&
          calcSliceUnchanged(
            epochsAtSend.assignments,
            sliceEpochRef.current.assignments,
          )
        ) {
          applyPatch.assignments = next.assignments;
          dirtyRef.current.assignments = false;
        }
        if (isCalculationPayload(responseBody)) {
          apply(responseBody, applyPatch);
          revisionRef.current = plan.calculationRevision;
        } else {
          setData((currentData) =>
            currentData
              ? { ...currentData, baseCalculationRevision: plan.calculationRevision }
              : currentData,
          );
        }
        const stillDirty = calcAnyDirty(dirtyRef.current);
        setDirty(stillDirty);
        const block = calcLinesSaveBlock(draftRef.current.lines);
        if (block) setError(block);
        if (!stillDirty) setSavedAt(new Date().toLocaleTimeString("ru-RU"));
        ok = true;
      });
    } finally {
      savesInFlight.current -= 1;
      if (savesInFlight.current === 0) setSaving(false);
    }
    return ok;
  }, [apply, quoteId]);

  const saveDirty = useCallback(async (opts?: { keepalive?: boolean }) => {
    const patch = calcDirtyPatch(dirtyRef.current, draftRef.current);
    if (!patch) return true;
    return savePatch(patch, opts);
  }, [savePatch]);

  useEffect(() => {
    if (!loadedRef.current || conflict || !dirty) return;
    const savable = calcSavableDirty(dirtyRef.current, draftRef.current.lines);
    const block = calcLinesSaveBlock(draftRef.current.lines);
    if (block) setError(block);
    if (!calcAnyDirty(savable)) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    const timer = setTimeout(() => {
      if (timerRef.current === timer) timerRef.current = null;
      void saveDirty();
    }, CALC_AUTOSAVE_MS);
    timerRef.current = timer;
    return () => {
      clearTimeout(timer);
      if (timerRef.current === timer) timerRef.current = null;
    };
  }, [dirty, conflict, shares, sharesCustom, expenses, lines, assignments, saveDirty]);

  async function reload() {
    const generation = ++loadGeneration.current;
    return saveQueueRef.current.enqueue(async () => {
      if (loadGeneration.current !== generation) return false;
      const json = await fetchCalculation(quoteId);
      if (loadGeneration.current !== generation) return false;
      if (!json) {
        setError(
          conflictRef.current
            ? "Не удалось загрузить калькуляцию с сервера"
            : "Не удалось загрузить",
        );
        return false;
      }
      conflictRef.current = false;
      setConflict(false);
      setConflictDetail("");
      setError("");
      dirtyRef.current = emptyCalcDirty();
      setDirty(false);
      apply(json);
      appliedGeneration.current = generation;
      loadedRef.current = true;
      return true;
    });
  }

  const flush = useCallback(async (opts?: { keepalive?: boolean }) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      await saveQueueRef.current.idle();
      if (conflictRef.current) return false;
      const block = calcLinesSaveBlock(draftRef.current.lines);
      const savable = calcSavableDirty(dirtyRef.current, draftRef.current.lines);
      if (calcAnyDirty(savable)) {
        const ok = await saveDirty(opts);
        if (!ok) return false;
        continue;
      }
      if (block) {
        setError(block);
        return false;
      }
      if (!calcAnyDirty(dirtyRef.current)) return true;
    }
    const block = calcLinesSaveBlock(draftRef.current.lines);
    if (block) {
      setError(block);
      return false;
    }
    return !calcAnyDirty(dirtyRef.current);
  }, [saveDirty]);

  async function retry() {
    setError("");
    return flush();
  }

  const flushRef = useRef(flush);
  useLayoutEffect(() => {
    flushRef.current = flush;
  }, [flush]);
  useEffect(() => {
    function onHide() {
      void flushRef.current({ keepalive: true });
    }
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      void flushRef.current({ keepalive: true });
    };
  }, []);

  return {
    data,
    shares,
    setShares,
    sharesCustom,
    setSharesCustom,
    expenses,
    setExpenses,
    lines,
    setLines,
    estimateBlocks,
    assignments,
    setAssignments,
    error,
    saving,
    savedAt,
    conflict,
    conflictDetail,
    dirty,
    reload,
    flush,
    retry,
    save: savePatch,
  };
}
