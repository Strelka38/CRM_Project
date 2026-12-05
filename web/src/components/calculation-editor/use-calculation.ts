"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchCalculation, patchCalculation } from "./api";
import { buildSaveBody, draftFromPayload } from "./payload";
import type {
  AssignmentRow,
  CalculationPatch,
  SubAllocation,
  CalculationPayload,
  EstimateBlock,
  ExpenseRow,
  LineRow,
  ShareRow,
} from "./types";

/** Ответ API калькуляции и его редактируемые срезы; загрузка и сохранение. */
export function useCalculation(quoteId: string) {
  const [data, setData] = useState<CalculationPayload | null>(null);
  const [shares, setShares] = useState<ShareRow[]>([]);
  const [sharesCustom, setSharesCustom] = useState(false);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [lines, setLines] = useState<LineRow[]>([]);
  const [estimateBlocks, setEstimateBlocks] = useState<EstimateBlock[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [subAllocations, setSubAllocations] = useState<SubAllocation[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const apply = useCallback((json: CalculationPayload) => {
    const draft = draftFromPayload(json);
    setData(json);
    setSharesCustom(draft.sharesCustom);
    setShares(draft.shares);
    setExpenses(draft.expenses);
    setLines(draft.lines);
    setAssignments(draft.assignments);
    setEstimateBlocks(draft.estimateBlocks);
    setSubAllocations(draft.subAllocations ?? []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchCalculation(quoteId).then((json) => {
      if (cancelled) return;
      if (!json) {
        setError("Не удалось загрузить");
        return;
      }
      setError("");
      apply(json);
    });
    return () => {
      cancelled = true;
    };
  }, [quoteId, apply]);

  async function reload() {
    setError("");
    const json = await fetchCalculation(quoteId);
    if (!json) {
      setError("Не удалось загрузить");
      return false;
    }
    apply(json);
    return true;
  }

  async function save(next?: CalculationPatch) {
    setSaving(true);
    setError("");
    const body = buildSaveBody(next, {
      sharesCustom,
      shares,
      expenses,
      lines,
      assignments,
      subAllocations,
    });
    const result = await patchCalculation(quoteId, body);
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    apply(result.data);
    setSavedAt(new Date().toLocaleTimeString("ru-RU"));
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
    subAllocations,
    setSubAllocations,
    error,
    saving,
    savedAt,
    reload,
    save,
  };
}
