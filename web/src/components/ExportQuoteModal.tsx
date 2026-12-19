"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { useSession } from "next-auth/react";
import { QuotePdfSheet } from "@/components/QuotePdfSheet";
import type { ZoneTab } from "@/components/QuoteZoneTabs";
import type { QuoteBlockInput } from "@/lib/quote-calc";
import { resolveEstimateDisclaimer } from "@/lib/commercial-terms";
import type { ExportFilters, ExportMeta } from "@/lib/export/quote-zones";
import {
  NEW_TEMPLATE_VALUE,
  STANDARD_TEMPLATE_ID,
  hasLastExportTemplateId,
  parseExportTemplates,
  readLastExportTemplateId,
  resolveExportTemplateId,
  signatureForTemplate,
  templateNameError,
  templateNoteForSelection,
  writeLastExportTemplateId,
  type ExportTemplate,
  type ExportTemplateSettings,
} from "@/lib/export/export-templates";
import {
  EXPORT_OPTION_ROWS,
  STANDARD_PRINT_OPTIONS,
  type ExportOptionRow,
  type QuotePrintOptions,
} from "@/lib/export/print-options";
import {
  defaultZoneOn,
  mergeZoneOn,
  prefsFromTemplate,
  readQuoteExportPrefs,
  reconcileQuoteExportPrefs,
  standardQuoteExportPrefs,
  writeQuoteExportPrefs,
  type QuoteExportPrefs,
} from "@/lib/export/export-prefs";
import { quoteSheetShowsIdentity } from "@/lib/quote-sheet-chrome";
import { cn } from "@/lib/cn";
import { useAlert, useConfirm, useNotify } from "@/components/ui/ConfirmProvider";
import {
  IconChevronDown,
  IconPencil,
  IconPlus,
  IconTrash,
  ICON_SIZE,
} from "@/components/ui/icons";

async function resolveExportMeta(meta: ExportMeta): Promise<ExportMeta> {
  let next = meta;
  const jobs: Array<Promise<void>> = [];
  if (!next.managerPhone?.trim() && next.ownerId) {
    jobs.push(
      fetch(`/api/users/${next.ownerId}`)
        .then(async (res) => {
          if (!res.ok) return;
          const data: unknown = await res.json();
          if (!data || typeof data !== "object") return;
          const phone =
            "phone" in data && typeof data.phone === "string" ? data.phone : "";
          const name =
            "name" in data && typeof data.name === "string" && data.name.trim()
              ? data.name
              : next.managerName;
          next = { ...next, managerPhone: phone, managerName: name };
        })
        .catch(() => undefined),
    );
  }
  if (next.contactId && next.clientId) {
    jobs.push(
      fetch(`/api/clients/${next.clientId}/contacts`)
        .then(async (res) => {
          if (!res.ok) return;
          const data: unknown = await res.json();
          if (!Array.isArray(data)) return;
          const contact = data.find(
            (row) =>
              row &&
              typeof row === "object" &&
              "id" in row &&
              row.id === next.contactId,
          );
          if (!contact || typeof contact !== "object") return;
          const name =
            "name" in contact && typeof contact.name === "string"
              ? contact.name.trim()
              : "";
          const phone =
            "phone" in contact && typeof contact.phone === "string"
              ? contact.phone.trim()
              : "";
          next = { ...next, contactName: name, clientPhone: phone };
        })
        .catch(() => undefined),
    );
  } else if (next.clientId && (!next.clientPhone?.trim() || !next.contactName?.trim())) {
    jobs.push(
      fetch(`/api/clients/${next.clientId}`)
        .then(async (res) => {
          if (!res.ok) return;
          const data: unknown = await res.json();
          if (!data || typeof data !== "object") return;
          const phone =
            "phone" in data && typeof data.phone === "string" ? data.phone.trim() : "";
          const name =
            "contactName" in data && typeof data.contactName === "string"
              ? data.contactName.trim()
              : "";
          next = {
            ...next,
            clientPhone: next.clientPhone?.trim() || phone,
            contactName: next.contactName?.trim() || name,
          };
        })
        .catch(() => undefined),
    );
  }
  if (next.venueId && !next.address?.trim()) {
    jobs.push(
      fetch(`/api/venues/${next.venueId}`)
        .then(async (res) => {
          if (!res.ok) return;
          const data: unknown = await res.json();
          if (!data || typeof data !== "object") return;
          const address =
            "address" in data && typeof data.address === "string"
              ? data.address.trim()
              : "";
          if (address) next = { ...next, address };
        })
        .catch(() => undefined),
    );
  }
  await Promise.all(jobs);
  return next;
}

type FilterKey =
  | "includeSummary"
  | "allTabsOneSheet"
  | "showEquipmentPrice"
  | "showConsumablePrice"
  | "showServicePrice"
  | "showKpGrandTotal";

type Props = {
  open: boolean;
  onClose: () => void;
  anchorRef: RefObject<HTMLDivElement | null>;
  quoteId: string;
  lifecycle: string;
  meta: ExportMeta;
  zones: ZoneTab[];
  blocks: QuoteBlockInput[];
};

type FormMode = "idle" | "create" | "edit";

type Snapshot = {
  templateId: string;
  settings: ExportTemplateSettings;
  zoneOn: Record<string, boolean>;
};

function standardFilters(): ExportTemplateSettings {
  return {
    includeSummary: false,
    allTabsOneSheet: true,
    showEquipmentPrice: true,
    showConsumablePrice: true,
    showServicePrice: true,
    showKpGrandTotal: true,
    print: { ...STANDARD_PRINT_OPTIONS },
  };
}

export function ExportQuoteModal({
  open,
  onClose,
  anchorRef,
  quoteId,
  lifecycle,
  meta,
  zones,
  blocks,
}: Props) {
  const notify = useNotify();
  const alert = useAlert();
  const confirm = useConfirm();
  const { data: session } = useSession();
  const userId = session?.user?.id?.trim() || "";
  const initial = standardFilters();
  const [templateId, setTemplateId] = useState(STANDARD_TEMPLATE_ID);
  const [templates, setTemplates] = useState<ExportTemplate[]>([]);
  const [defaultTemplateId, setDefaultTemplateId] = useState(STANDARD_TEMPLATE_ID);
  const [formMode, setFormMode] = useState<FormMode>("idle");
  const [draftName, setDraftName] = useState("");
  const [nameError, setNameError] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [includeSummary, setIncludeSummary] = useState(initial.includeSummary);
  const [allTabsOneSheet, setAllTabsOneSheet] = useState(initial.allTabsOneSheet);
  const [showEquipmentPrice, setShowEquipmentPrice] = useState(initial.showEquipmentPrice);
  const [showConsumablePrice, setShowConsumablePrice] = useState(
    initial.showConsumablePrice,
  );
  const [showServicePrice, setShowServicePrice] = useState(initial.showServicePrice);
  const [showKpGrandTotal, setShowKpGrandTotal] = useState(initial.showKpGrandTotal);
  const [print, setPrint] = useState<QuotePrintOptions>(initial.print);
  const [zoneOn, setZoneOn] = useState<Record<string, boolean>>(() =>
    defaultZoneOn(zones),
  );
  const [busy, setBusy] = useState<"pdf" | "xls" | "preview" | "link" | null>(null);
  const [preview, setPreview] = useState<{
    url: string;
    filename: string;
    title: string;
  } | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const interactGen = useRef(0);
  const snapshotRef = useRef<Snapshot | null>(null);
  const saveLock = useRef(false);
  const [place, setPlace] = useState<{
    top: number;
    left: number;
    maxHeight: number;
  } | null>(null);
  const [sharePath, setSharePath] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const closed = lifecycle === "COMPLETED";
  const creating = formMode !== "idle";
  const customSelected = templateId !== STANDARD_TEMPLATE_ID;

  const [zonesSeen, setZonesSeen] = useState(zones);
  const [quoteSeen, setQuoteSeen] = useState(quoteId);
  const [openSeen, setOpenSeen] = useState(open);
  const [userSeen, setUserSeen] = useState(userId);
  const [hydratedFor, setHydratedFor] = useState<string | null>(null);
  const [templatesReady, setTemplatesReady] = useState(false);

  function markInteracted() {
    interactGen.current += 1;
  }

  const applySavedPrefs = useCallback(
    (saved: QuoteExportPrefs) => {
      setTemplateId(saved.templateId);
      setIncludeSummary(saved.includeSummary);
      setAllTabsOneSheet(saved.allTabsOneSheet);
      setShowEquipmentPrice(saved.showEquipmentPrice);
      setShowConsumablePrice(saved.showConsumablePrice);
      setShowServicePrice(saved.showServicePrice);
      setShowKpGrandTotal(saved.showKpGrandTotal);
      setPrint({ ...saved.print });
      setZoneOn(mergeZoneOn(zones, saved.zoneOn));
    },
    [zones],
  );

  function applyFresh() {
    const fresh = standardQuoteExportPrefs(zones);
    setTemplateId(fresh.templateId);
    setIncludeSummary(fresh.includeSummary);
    setAllTabsOneSheet(fresh.allTabsOneSheet);
    setShowEquipmentPrice(fresh.showEquipmentPrice);
    setShowConsumablePrice(fresh.showConsumablePrice);
    setShowServicePrice(fresh.showServicePrice);
    setShowKpGrandTotal(fresh.showKpGrandTotal);
    setPrint({ ...fresh.print });
    setZoneOn(fresh.zoneOn);
  }

  if (userId && userSeen !== userId) {
    setUserSeen(userId);
    setHydratedFor(null);
    setTemplatesReady(false);
  }
  if (quoteSeen !== quoteId) {
    setQuoteSeen(quoteId);
    setHydratedFor(null);
    setTemplatesReady(false);
    if (userId) {
      const saved = readQuoteExportPrefs(quoteId, userId);
      if (saved) setZoneOn(mergeZoneOn(zones, saved.zoneOn));
      else applyFresh();
    }
  }
  if (open !== openSeen) {
    setOpenSeen(open);
    if (open && userId) {
      setTemplatesReady(false);
      setHydratedFor(null);
      const saved = readQuoteExportPrefs(quoteId, userId);
      if (saved) setZoneOn(mergeZoneOn(zones, saved.zoneOn));
    }
  }
  if (zonesSeen !== zones) {
    setZonesSeen(zones);
    setZoneOn((prev) => mergeZoneOn(zones, prev));
  }

  useEffect(() => {
    if (!open || !userId) return;
    let cancelled = false;
    const started = interactGen.current;
    void fetch("/api/export-templates")
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data: unknown) => {
        if (cancelled) return;
        if (!data || typeof data !== "object") {
          setTemplatesReady(false);
          notify({ title: "Не удалось загрузить шаблоны", tone: "danger" });
          return;
        }
        const list =
          "templates" in data ? parseExportTemplates(data.templates) : [];
        setTemplates(list);
        const serverDefault =
          "defaultTemplateId" in data && typeof data.defaultTemplateId === "string"
            ? resolveExportTemplateId(data.defaultTemplateId, list)
            : STANDARD_TEMPLATE_ID;
        setDefaultTemplateId(serverDefault);
        setTemplatesReady(true);
        if (interactGen.current !== started || snapshotRef.current) {
          setHydratedFor(quoteId);
          return;
        }
        setFormMode("idle");
        setNameError("");
        const stored = readQuoteExportPrefs(quoteId, userId);
        const next = reconcileQuoteExportPrefs({
          stored,
          templates: list,
          defaultTemplateId: serverDefault,
          lastTemplateId: readLastExportTemplateId(userId),
          hasLastTemplate: hasLastExportTemplateId(userId),
          zones,
        });
        applySavedPrefs(next);
        writeQuoteExportPrefs(quoteId, next, userId);
        const last = readLastExportTemplateId(userId);
        if (
          hasLastExportTemplateId(userId) &&
          last !== STANDARD_TEMPLATE_ID &&
          resolveExportTemplateId(last, list) !== last
        ) {
          writeLastExportTemplateId(next.templateId, userId);
        }
        setHydratedFor(quoteId);
      })
      .catch(() => {
        if (cancelled) return;
        setTemplatesReady(false);
        notify({ title: "Не удалось загрузить шаблоны", tone: "danger" });
      });
    return () => {
      cancelled = true;
    };
  }, [open, quoteId, zones, userId, applySavedPrefs, notify]);

  useEffect(() => {
    if (hydratedFor !== quoteId || !userId || !templatesReady) return;
    if (formMode !== "idle") return;
    writeQuoteExportPrefs(
      quoteId,
      prefsFromTemplate(
        templateId,
        {
          includeSummary,
          allTabsOneSheet,
          showEquipmentPrice,
          showConsumablePrice,
          showServicePrice,
          showKpGrandTotal,
          print,
        },
        zoneOn,
        signatureForTemplate(templateId, templates),
      ),
      userId,
    );
  }, [
    hydratedFor,
    quoteId,
    userId,
    templatesReady,
    formMode,
    templateId,
    templates,
    includeSummary,
    allTabsOneSheet,
    showEquipmentPrice,
    showConsumablePrice,
    showServicePrice,
    showKpGrandTotal,
    print,
    zoneOn,
  ]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      const res = await fetch(`/api/quotes/${quoteId}/share`);
      if (!res.ok || cancelled) return;
      const data: unknown = await res.json();
      const path =
        data &&
        typeof data === "object" &&
        "path" in data &&
        typeof data.path === "string"
          ? data.path
          : null;
      if (!cancelled) setSharePath(path);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, quoteId]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    function placeMenu() {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(384, window.innerWidth - 20);
      let left = rect.right - width;
      if (left < 8) left = 8;
      if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - 8 - width);
      const maxHeight = Math.min(576, Math.max(220, window.innerHeight - 16));
      let top = rect.bottom + 4;
      if (top + Math.min(maxHeight, 280) > window.innerHeight - 8) {
        top = Math.max(8, window.innerHeight - 8 - maxHeight);
      }
      setPlace({ top, left, maxHeight });
    }
    placeMenu();
    window.addEventListener("resize", placeMenu);
    window.addEventListener("scroll", placeMenu, true);
    return () => {
      window.removeEventListener("resize", placeMenu);
      window.removeEventListener("scroll", placeMenu, true);
    };
  }, [open, anchorRef]);

  const cancelForm = useCallback(() => {
    const snap = snapshotRef.current;
    if (snap) {
      setTemplateId(snap.templateId);
      setIncludeSummary(snap.settings.includeSummary);
      setAllTabsOneSheet(snap.settings.allTabsOneSheet);
      setShowEquipmentPrice(snap.settings.showEquipmentPrice);
      setShowConsumablePrice(snap.settings.showConsumablePrice);
      setShowServicePrice(snap.settings.showServicePrice);
      setShowKpGrandTotal(snap.settings.showKpGrandTotal);
      setPrint({ ...snap.settings.print });
      setZoneOn({ ...snap.zoneOn });
      snapshotRef.current = null;
    }
    setFormMode("idle");
    setDraftName("");
    setNameError("");
  }, []);

  useEffect(() => {
    if (!open) cancelForm();
  }, [open, cancelForm]);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (previewUrlRef.current) return;
      if (formMode !== "idle") return;
      const target = event.target as Node;
      if (anchorRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      onClose();
    }
    function onKey(event: KeyboardEvent) {
      if (previewUrlRef.current) return;
      if (event.key !== "Escape") return;
      if (formMode !== "idle") {
        event.preventDefault();
        cancelForm();
        return;
      }
      onClose();
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose, anchorRef, formMode, cancelForm]);

  const selectedCount = zones.filter(
    (z) => z.active !== false && zoneOn[z.id] !== false,
  ).length;
  const summaryAvailable = quoteSheetShowsIdentity(selectedCount);

  const filters: ExportFilters = useMemo(
    () => ({
      includeSummary: includeSummary && summaryAvailable,
      allTabsOneSheet,
      showEquipmentPrice,
      showConsumablePrice,
      showServicePrice,
      showKpGrandTotal,
      zoneIds: zones
        .filter((z) => z.active !== false && zoneOn[z.id] !== false)
        .map((z) => z.id),
      print,
    }),
    [
      includeSummary,
      allTabsOneSheet,
      showEquipmentPrice,
      showConsumablePrice,
      showServicePrice,
      showKpGrandTotal,
      zoneOn,
      zones,
      summaryAvailable,
      print,
    ],
  );

  const optionRows = useMemo(() => {
    const out: ExportOptionRow[] = [];
    for (const row of EXPORT_OPTION_ROWS) {
      if (row.kind === "filter" && row.key === "includeSummary" && !summaryAvailable) {
        continue;
      }
      if (row.kind === "gap" && (out.length === 0 || out[out.length - 1]?.kind === "gap")) {
        continue;
      }
      out.push(row);
    }
    while (out[out.length - 1]?.kind === "gap") out.pop();
    return out;
  }, [summaryAvailable]);


  function closePreview() {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
    setPreview(null);
  }

  if (!open && !preview) return null;

  function currentSettings(): ExportTemplateSettings {
    return {
      includeSummary,
      allTabsOneSheet,
      showEquipmentPrice,
      showConsumablePrice,
      showServicePrice,
      showKpGrandTotal,
      print,
    };
  }

  function applyStandard() {
    const next = standardFilters();
    const zoneOnNext = defaultZoneOn(zones);
    setIncludeSummary(next.includeSummary);
    setAllTabsOneSheet(next.allTabsOneSheet);
    setShowEquipmentPrice(next.showEquipmentPrice);
    setShowConsumablePrice(next.showConsumablePrice);
    setShowServicePrice(next.showServicePrice);
    setShowKpGrandTotal(next.showKpGrandTotal);
    setPrint(next.print);
    setZoneOn(zoneOnNext);
    setHydratedFor(quoteId);
    if (userId) {
      writeQuoteExportPrefs(
        quoteId,
        prefsFromTemplate(
          STANDARD_TEMPLATE_ID,
          next,
          zoneOnNext,
          signatureForTemplate(STANDARD_TEMPLATE_ID, templates),
        ),
        userId,
      );
    }
  }

  function applySettings(
    settings: ExportTemplateSettings,
    nextTemplateId = templateId,
  ) {
    setIncludeSummary(settings.includeSummary);
    setAllTabsOneSheet(settings.allTabsOneSheet);
    setShowEquipmentPrice(settings.showEquipmentPrice);
    setShowConsumablePrice(settings.showConsumablePrice);
    setShowServicePrice(settings.showServicePrice);
    setShowKpGrandTotal(settings.showKpGrandTotal);
    setPrint({ ...settings.print });
    setHydratedFor(quoteId);
    if (userId) {
      writeQuoteExportPrefs(
        quoteId,
        prefsFromTemplate(
          nextTemplateId,
          settings,
          zoneOn,
          signatureForTemplate(nextTemplateId, templates),
        ),
        userId,
      );
    }
  }

  function takeSnapshot() {
    snapshotRef.current = {
      templateId,
      settings: currentSettings(),
      zoneOn: { ...zoneOn },
    };
  }

  function startCreate() {
    if (!templatesReady) return;
    markInteracted();
    takeSnapshot();
    setFormMode("create");
    setDraftName("");
    setNameError("");
    setOptionsOpen(true);
  }

  function startEdit() {
    if (!templatesReady || !customSelected) return;
    const current = templates.find((item) => item.id === templateId);
    if (!current) return;
    markInteracted();
    takeSnapshot();
    setFormMode("edit");
    setDraftName(current.name);
    setNameError("");
    setOptionsOpen(true);
  }

  function persistPrefs(nextTemplateId = templateId, list = templates) {
    setHydratedFor(quoteId);
    if (!userId) return;
    writeQuoteExportPrefs(
      quoteId,
      prefsFromTemplate(
        nextTemplateId,
        currentSettings(),
        zoneOn,
        signatureForTemplate(nextTemplateId, list),
      ),
      userId,
    );
  }

  async function saveTemplate() {
    if (saveLock.current || savingTemplate || formMode === "idle") return;
    const existing =
      formMode === "edit"
        ? templates.filter((item) => item.id !== templateId)
        : templates;
    const error = templateNameError(draftName, existing);
    if (error) {
      setNameError(error);
      return;
    }
    saveLock.current = true;
    setSavingTemplate(true);
    setNameError("");
    const payload =
      formMode === "edit"
        ? {
            id: templateId,
            name: draftName.trim(),
            settings: currentSettings(),
          }
        : { name: draftName.trim(), settings: currentSettings() };
    try {
      const res = await fetch("/api/export-templates", {
        method: formMode === "edit" ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok || !data || typeof data !== "object") {
        const message =
          data &&
          typeof data === "object" &&
          "error" in data &&
          typeof data.error === "string"
            ? data.error
            : "Не удалось сохранить";
        setNameError(message);
        return;
      }
      const list = "templates" in data ? parseExportTemplates(data.templates) : templates;
      setTemplates(list);
      const createdId =
        "template" in data &&
        data.template &&
        typeof data.template === "object" &&
        "id" in data.template &&
        typeof data.template.id === "string"
          ? data.template.id
          : "";
      const nextId = formMode === "edit" ? templateId : createdId;
      if (nextId) {
        setTemplateId(nextId);
        if (userId) writeLastExportTemplateId(nextId, userId);
        persistPrefs(nextId, list);
      }
      snapshotRef.current = null;
      setFormMode("idle");
      setDraftName("");
      markInteracted();
    } catch {
      setNameError("Не удалось сохранить");
    } finally {
      saveLock.current = false;
      setSavingTemplate(false);
    }
  }

  async function removeSelected() {
    if (!customSelected) return;
    const current = templates.find((item) => item.id === templateId);
    if (!current) return;
    if (
      !(await confirm({
        title: "Удалить шаблон?",
        description: current.name,
        confirmLabel: "Удалить",
        tone: "danger",
      }))
    ) {
      return;
    }
    setSavingTemplate(true);
    try {
      const res = await fetch(
        `/api/export-templates?id=${encodeURIComponent(templateId)}`,
        { method: "DELETE" },
      );
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok || !data || typeof data !== "object") {
        notify({ title: "Не удалось удалить шаблон", tone: "danger" });
        return;
      }
      const list = "templates" in data ? parseExportTemplates(data.templates) : [];
      setTemplates(list);
      const nextDefault =
        "defaultTemplateId" in data && typeof data.defaultTemplateId === "string"
          ? resolveExportTemplateId(data.defaultTemplateId, list)
          : defaultTemplateId;
      setDefaultTemplateId(nextDefault);
      const fallback = resolveExportTemplateId(nextDefault, list);
      setTemplateId(fallback);
      if (userId) writeLastExportTemplateId(fallback, userId);
      if (fallback === STANDARD_TEMPLATE_ID) applyStandard();
      else {
        const saved = list.find((item) => item.id === fallback);
        if (saved) applySettings(saved.settings, fallback);
        else applyStandard();
      }
      setFormMode("idle");
      markInteracted();
    } catch {
      notify({ title: "Не удалось удалить шаблон", tone: "danger" });
    } finally {
      setSavingTemplate(false);
    }
  }

  function filterValue(key: FilterKey) {
    if (key === "includeSummary") return includeSummary;
    if (key === "allTabsOneSheet") return allTabsOneSheet;
    if (key === "showEquipmentPrice") return showEquipmentPrice;
    if (key === "showConsumablePrice") return showConsumablePrice;
    if (key === "showServicePrice") return showServicePrice;
    return showKpGrandTotal;
  }

  function setFilter(key: FilterKey, value: boolean) {
    if (key === "includeSummary") setIncludeSummary(value);
    else if (key === "allTabsOneSheet") setAllTabsOneSheet(value);
    else if (key === "showEquipmentPrice") setShowEquipmentPrice(value);
    else if (key === "showConsumablePrice") setShowConsumablePrice(value);
    else if (key === "showServicePrice") setShowServicePrice(value);
    else setShowKpGrandTotal(value);
  }

  async function run(kind: "pdf" | "xls" | "preview") {
    if (!templatesReady) {
      notify({ title: "Шаблоны ещё загружаются", tone: "warning" });
      return;
    }
    if (filters.zoneIds.length === 0) {
      notify({ title: "Выберите хотя бы одну зону", tone: "warning" });
      return;
    }
    persistPrefs();
    setBusy(kind);
    try {
      const mod = await import("@/lib/export/quote-zones");
      const resolved = await resolveExportMeta(meta);
      const selectedNote = templateNoteForSelection(templates, templateId);
      const printed = {
        ...resolved,
        estimateDisclaimer: resolveEstimateDisclaimer(
          meta.estimateDisclaimer,
          selectedNote,
        ),
      };
      if (kind === "preview") {
        try {
          const file = await mod.exportQuoteZonesPdf(
            printed,
            zones,
            blocks,
            filters,
            { download: false },
          );
          const url = URL.createObjectURL(file.blob);
          const previous = previewUrlRef.current;
          previewUrlRef.current = url;
          if (previous) {
            window.setTimeout(() => URL.revokeObjectURL(previous), 1500);
          }
          setPreview({
            url,
            filename: file.filename,
            title: printed.eventName?.trim() || "Коммерческое предложение",
          });
        } catch (error) {
          notify({
            title:
              error instanceof Error ? error.message : "Не удалось собрать PDF",
            tone: "danger",
          });
        }
      } else if (kind === "pdf") {
        await mod.exportQuoteZonesPdf(printed, zones, blocks, filters);
      } else {
        await mod.exportQuoteZonesExcel(printed, zones, blocks, filters);
      }
    } finally {
      setBusy(null);
    }
  }

  async function publishLink() {
    if (closed) return;
    if (!templatesReady) {
      notify({ title: "Шаблоны ещё загружаются", tone: "warning" });
      return;
    }
    if (filters.zoneIds.length === 0) {
      notify({ title: "Выберите хотя бы одну зону", tone: "warning" });
      return;
    }
    persistPrefs();
    setBusy("link");
    setCopied(false);
    try {
      const res = await fetch(`/api/quotes/${quoteId}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...filters, templateId }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const message =
          data &&
          typeof data === "object" &&
          "error" in data &&
          typeof data.error === "string"
            ? data.error
            : "Не удалось создать ссылку";
        notify({ title: message, tone: "danger" });
        return;
      }
      const path =
        data &&
        typeof data === "object" &&
        "path" in data &&
        typeof data.path === "string"
          ? data.path
          : null;
      setSharePath(path);
    } catch {
      notify({ title: "Не удалось создать ссылку", tone: "danger" });
    } finally {
      setBusy(null);
    }
  }

  async function copyLink() {
    if (!sharePath) return;
    const url = `${window.location.origin}${sharePath}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      await alert({ title: "Скопируйте ссылку", description: url });
    }
  }

  async function revokeLink() {
    setBusy("link");
    setCopied(false);
    try {
      const res = await fetch(`/api/quotes/${quoteId}/share`, { method: "DELETE" });
      if (res.ok) setSharePath(null);
    } finally {
      setBusy(null);
    }
  }

  const shareUrl = sharePath ? `${typeof window === "undefined" ? "" : window.location.origin}${sharePath}` : "";

  return (
    <>
    {preview ? (
      <QuotePdfSheet
        variant="modal"
        url={preview.url}
        filename={preview.filename}
        title={preview.title}
        onClose={closePreview}
      />
    ) : null}
    {open && place && typeof document !== "undefined"
      ? createPortal(
    <div
      ref={menuRef}
      role="dialog"
      aria-label="Экспорт сметы"
      className="fixed z-[55] flex w-[min(24rem,calc(100vw-1.25rem))] flex-col overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--panel)] shadow-lg"
      style={{ top: place.top, left: place.left, maxHeight: place.maxHeight }}
    >
      <div className="flex items-center justify-between gap-3 px-3 pt-3">
        <p className="text-sm font-medium">Коммерческое предложение</p>
        <button
          type="button"
          aria-expanded={optionsOpen}
          onClick={() => setOptionsOpen((value) => !value)}
          className={cn(
            "text-sm",
            optionsOpen
              ? "font-medium text-[var(--accent-deep)]"
              : "text-[var(--accent)] hover:text-[var(--accent-deep)]",
          )}
        >
          Опции
        </button>
      </div>

      <div className="flex flex-col gap-2 px-3 pt-2 pb-2">
        <label className="flex items-center gap-2 text-sm">
          <span className="shrink-0 text-[var(--muted)]">Шаблон</span>
          <span className="relative min-w-0 flex-1">
            <select
              className="h-8 w-full appearance-none rounded-md border border-[var(--line)] bg-[var(--panel)] pl-2.5 pr-8 text-sm leading-8 text-[var(--ink)] outline-none focus-visible:border-[var(--accent)]"
              value={formMode === "create" ? NEW_TEMPLATE_VALUE : templateId}
              aria-label="Шаблон"
              disabled={savingTemplate || !templatesReady}
              onChange={(event) => {
                const next = event.target.value;
                if (!templatesReady) return;
                markInteracted();
                if (next === NEW_TEMPLATE_VALUE) {
                  startCreate();
                  return;
                }
                if (formMode !== "idle") cancelForm();
                setFormMode("idle");
                setNameError("");
                setTemplateId(next);
                if (userId) writeLastExportTemplateId(next, userId);
                setHydratedFor(quoteId);
                if (next === STANDARD_TEMPLATE_ID) applyStandard();
                else {
                  const saved = templates.find((item) => item.id === next);
                  if (saved) applySettings(saved.settings, next);
                }
              }}
            >
              <option value={STANDARD_TEMPLATE_ID}>Стандартный шаблон</option>
              {templates.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
              <option value={NEW_TEMPLATE_VALUE}>Создать новый</option>
            </select>
            <IconChevronDown
              size={ICON_SIZE.sm}
              className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--muted)]"
            />
          </span>
        </label>
        {creating ? null : (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={savingTemplate || !templatesReady}
            onClick={startCreate}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--line)] px-2 text-sm text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-40"
          >
            <IconPlus size={ICON_SIZE.sm} />
            Создать
          </button>
          <button
            type="button"
            disabled={savingTemplate || !customSelected || !templatesReady}
            onClick={startEdit}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--line)] px-2 text-sm text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-40"
          >
            <IconPencil size={ICON_SIZE.sm} />
            Редактировать
          </button>
          <button
            type="button"
            disabled={savingTemplate || !customSelected || !templatesReady}
            onClick={() => void removeSelected()}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--line)] px-2 text-sm text-[var(--danger)] hover:border-[var(--danger)] disabled:opacity-40"
          >
            <IconTrash size={ICON_SIZE.sm} />
            Удалить
          </button>
        </div>
        )}
      </div>
      {creating ? (
        <div className="px-3 pb-3">
          <label className="block text-sm">
            <span className="text-[var(--muted)]">
              {formMode === "edit" ? "Название шаблона" : "Название нового шаблона"}
            </span>
            <input
              autoFocus
              aria-label="Название шаблона"
              placeholder="Название шаблона"
              value={draftName}
              onChange={(event) => setDraftName(event.target.value)}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Escape") {
                  event.preventDefault();
                  cancelForm();
                  return;
                }
                if (event.key === "Enter") {
                  event.preventDefault();
                  if (event.repeat || saveLock.current || savingTemplate) return;
                  void saveTemplate();
                }
              }}
              className="mt-1 h-8 w-full rounded-md border border-[var(--line)] bg-[var(--panel)] px-2.5 text-sm leading-8 text-[var(--ink)] outline-none placeholder:text-[var(--muted)] focus-visible:border-[var(--accent)]"
            />
          </label>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Сохранятся текущие опции
            {formMode === "create" ? ", в том числе на основе стандартного." : "."}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={savingTemplate}
              onClick={() => void saveTemplate()}
              className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm text-white disabled:opacity-40"
            >
              {savingTemplate ? "Сохранение…" : "Сохранить"}
            </button>
            <button
              type="button"
              disabled={savingTemplate}
              onClick={cancelForm}
              className="rounded-md border border-[var(--line)] px-3 py-1.5 text-sm disabled:opacity-40"
            >
              Отмена
            </button>
          </div>
          {nameError ? (
            <p className="mt-1 text-xs text-[var(--danger)]">{nameError}</p>
          ) : null}
        </div>
      ) : (
        <div className="h-1" />
      )}

      {optionsOpen ? (
        <div className="min-h-0 flex-1 overflow-y-auto border-t border-[var(--line)] px-3 py-2 text-sm">
          {optionRows.map((row, index) => {
            if (row.kind === "gap") {
              return <div key={`gap-${index}`} className="my-1.5 h-px bg-[var(--line)]" />;
            }
            const checked =
              row.kind === "print" ? print[row.key] : filterValue(row.key);
            return (
              <label key={`${row.kind}-${row.key}`} className="flex items-start gap-2 py-1">
                  <input
                  type="checkbox"
                  className="mt-0.5"
                  disabled={!templatesReady}
                  checked={checked}
                  onChange={(event) => {
                    const value = event.target.checked;
                    markInteracted();
                    if (formMode === "idle") setHydratedFor(quoteId);
                    if (row.kind === "print") {
                      const nextPrint = { ...print, [row.key]: value };
                      setPrint(nextPrint);
                      if (userId && formMode === "idle") {
                        writeQuoteExportPrefs(
                          quoteId,
                          prefsFromTemplate(
                            templateId,
                            { ...currentSettings(), print: nextPrint },
                            zoneOn,
                            signatureForTemplate(templateId, templates),
                          ),
                          userId,
                        );
                      }
                    } else {
                      setFilter(row.key, value);
                      if (userId && formMode === "idle") {
                        writeQuoteExportPrefs(
                          quoteId,
                          prefsFromTemplate(
                            templateId,
                            { ...currentSettings(), [row.key]: value },
                            zoneOn,
                            signatureForTemplate(templateId, templates),
                          ),
                          userId,
                        );
                      }
                    }
                  }}
                />
                <span>{row.label}</span>
              </label>
            );
          })}
          {zones.length > 0 ? (
            <>
              <div className="my-1.5 h-px bg-[var(--line)]" />
              <p className="ui-label py-1">Зоны</p>
              {zones.map((zone) => (
                <label key={zone.id} className="flex items-start gap-2 py-1">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    disabled={zone.active === false || !templatesReady}
                    checked={zone.active !== false && zoneOn[zone.id] === true}
                    onChange={(event) => {
                      const nextZone = {
                        ...zoneOn,
                        [zone.id]: event.target.checked,
                      };
                      markInteracted();
                      if (formMode === "idle") setHydratedFor(quoteId);
                      setZoneOn(nextZone);
                      if (userId && formMode === "idle") {
                        writeQuoteExportPrefs(
                          quoteId,
                          prefsFromTemplate(
                            templateId,
                            currentSettings(),
                            nextZone,
                            signatureForTemplate(templateId, templates),
                          ),
                          userId,
                        );
                      }
                    }}
                  />
                  <span>{zone.active === false ? `${zone.name} (выкл.)` : zone.name}</span>
                </label>
              ))}
            </>
          ) : null}
        </div>
      ) : null}

      {creating ? null : (
      <div className="flex shrink-0 flex-wrap gap-2 border-t border-[var(--line)] px-3 py-3">
        <button
          type="button"
          disabled={busy !== null || !templatesReady}
          onClick={() => void run("pdf")}
          className="rounded-md bg-[var(--accent)] px-3 py-2 text-sm text-white disabled:opacity-40"
        >
          {busy === "pdf" ? "PDF…" : "Скачать (pdf)"}
        </button>
        <button
          type="button"
          disabled={busy !== null || !templatesReady}
          onClick={() => void run("xls")}
          className="rounded-md bg-[var(--solid)] px-3 py-2 text-sm text-[var(--on-solid)] disabled:opacity-40"
        >
          {busy === "xls" ? "Excel…" : "Скачать (xls)"}
        </button>
        <button
          type="button"
          disabled={busy !== null || !templatesReady}
          onClick={() => void run("preview")}
          className="rounded-md border border-[var(--line)] px-3 py-2 text-sm disabled:opacity-40"
        >
          Предпросмотр
        </button>
        <button
          type="button"
          disabled={busy !== null || closed || !templatesReady}
          title={closed ? "Мероприятие завершено" : undefined}
          onClick={() => void publishLink()}
          className="w-full rounded-md border border-[var(--line)] px-3 py-2 text-sm disabled:opacity-40"
        >
          {busy === "link"
            ? "Ссылка…"
            : sharePath
              ? "Обновить ссылку"
              : "Ссылка для клиента"}
        </button>
      </div>
      )}
      {sharePath && !creating ? (
        <div className="shrink-0 space-y-2 border-t border-[var(--line)] px-3 py-3">
          <p className="text-xs text-[var(--muted)]">
            Клиент видит актуальную смету. Когда статус станет «Завершено», ссылка удалится.
          </p>
          <input
            readOnly
            value={shareUrl}
            aria-label="Ссылка для клиента"
            className="field h-8 w-full min-w-0 px-2 text-xs"
            onFocus={(event) => event.currentTarget.select()}
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void copyLink()}
              className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm text-white disabled:opacity-40"
            >
              {copied ? "Скопировано" : "Копировать"}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void revokeLink()}
              className="rounded-md border border-[var(--line)] px-3 py-1.5 text-sm disabled:opacity-40"
            >
              Удалить ссылку
            </button>
          </div>
        </div>
      ) : null}
    </div>,
    document.body,
    )
      : null}
    </>
  );
}
