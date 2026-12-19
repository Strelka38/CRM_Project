"use client";

import {
  useCallback,
  useEffect,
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
import { createSerialQueue } from "@/lib/quote-content-revision";
import { incompleteSubAllocationMessage } from "@/lib/calc-subcontract";
import { fetchCalculation, patchCalculation } from "./api";
import {
  buildSaveBody,
  draftFromPayload,
  isFullCalculationPatch,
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

function isCalculationPayload(value: unknown): value is CalculationPayload {
  if (!value || typeof value !== "object") return false;
  const record = value as { id?: unknown; calculation?: unknown };
  return (
    typeof record.id === "string" &&
    !!record.calculation &&
    typeof record.calculation === "object"
  );
}

/** Ответ API калькуляции и его редактируемые срезы; загрузка и сохранение. */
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

  const revisionRef = useRef(0);
  const editEpochRef = useRef(0);
  const loadGeneration = useRef(0);
  const appliedGeneration = useRef(0);
  const conflictRef = useRef(false);
  const savesInFlight = useRef(0);
  const saveQueueRef = useRef(createSerialQueue());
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

  const setShares = useCallback<Dispatch<SetStateAction<ShareRow[]>>>((value) => {
    editEpochRef.current += 1;
    setSharesState(value);
  }, []);
  const setSharesCustom = useCallback<Dispatch<SetStateAction<boolean>>>((value) => {
    editEpochRef.current += 1;
    setSharesCustomState(value);
  }, []);
  const setExpenses = useCallback<Dispatch<SetStateAction<ExpenseRow[]>>>((value) => {
    editEpochRef.current += 1;
    setExpensesState(value);
  }, []);
  const setLines = useCallback<Dispatch<SetStateAction<LineRow[]>>>((value) => {
    editEpochRef.current += 1;
    setLinesState(value);
  }, []);
  const setAssignments = useCallback<Dispatch<SetStateAction<AssignmentRow[]>>>(
    (value) => {
      editEpochRef.current += 1;
      setAssignmentsState(value);
    },
    [],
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
    void fetchCalculation(quoteId).then((json) => {
      if (cancelled || loadGeneration.current !== generation) return;
      conflictRef.current = false;
      setConflict(false);
      setConflictDetail("");
      if (!json) {
        setError("Не удалось загрузить");
        return;
      }
      setError("");
      apply(json);
      appliedGeneration.current = generation;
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
      apply(json);
      appliedGeneration.current = generation;
      return true;
    });
  }

  async function save(next?: CalculationPatch) {
    if (conflictRef.current) return;
    const linesForSave = next?.lines ?? (isFullCalculationPatch(next) ? lines : null);
    if (linesForSave) {
      const incomplete = incompleteSubAllocationMessage(linesForSave);
      if (incomplete) {
        setError(incomplete);
        return;
      }
    }
    const appliedAtSend = appliedGeneration.current;
    const requestedAtSend = loadGeneration.current;
    const epochAtSend = editEpochRef.current;
    const current = { sharesCustom, shares, expenses, lines, assignments };
    savesInFlight.current += 1;
    setSaving(true);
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
          epochAtSend,
          epochNow: editEpochRef.current,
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
        if (plan.kind === "apply" && isCalculationPayload(responseBody)) {
          apply(responseBody, next);
          revisionRef.current = plan.calculationRevision;
          setSavedAt(new Date().toLocaleTimeString("ru-RU"));
          return;
        }
        setData((currentData) =>
          currentData
            ? { ...currentData, baseCalculationRevision: plan.calculationRevision }
            : currentData,
        );
      });
    } finally {
      savesInFlight.current -= 1;
      if (savesInFlight.current === 0) setSaving(false);
    }
  }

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
    reload,
    save,
  };
}
