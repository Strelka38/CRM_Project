import {
  ICON_SIZE,
  IconBriefcase,
  IconComponents,
  IconFolder,
  IconFolderOpen,
  IconId,
  IconPackage,
  IconQrcode,
  IconStack,
  IconTool,
  IconUser,
  type AppIcon,
} from "@/components/ui/icons";
import { normalizeOwners, ownerShorts } from "@/lib/catalog-owner";
import type { Item } from "./types";

const KIND_ICON: Record<string, AppIcon> = {
  kit: IconStack,
  unit: IconQrcode,
  SERVICE: IconTool,
  CONSUMABLE: IconPackage,
  COMPONENT: IconComponents,
  PERSONNEL: IconUser,
};

export function TypeGlyph({
  kind,
  open,
}: {
  kind: "folder" | "kit" | "unit" | string;
  open?: boolean;
}) {
  const folder = kind === "folder";
  const Icon = folder ? (open ? IconFolderOpen : IconFolder) : (KIND_ICON[kind] ?? IconBriefcase);
  return (
    <span className="inline-flex size-6 shrink-0 items-center justify-center rounded border border-[var(--line)] bg-[var(--panel-muted)] text-[var(--ink)]">
      <Icon size={ICON_SIZE.sm} className={folder ? "text-[var(--muted)]" : undefined} />
    </span>
  );
}

export function CardProfileButton({
  onClick,
  label,
}: {
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className="tap-target inline-flex items-center gap-1.5 rounded-md text-sm text-[var(--accent)] hover:bg-[var(--header-hover)] md:p-1"
      onClick={onClick}
    >
      <IconId size={ICON_SIZE.lg} />
      {/* На телефоне иконка без подписи не читается, на десктопе хватает title. */}
      <span className="md:hidden">{label}</span>
    </button>
  );
}

export function FirmTag({
  owners,
  owner,
}: {
  owners?: Item["owners"];
  owner?: Item["owner"];
}) {
  const shorts = ownerShorts(normalizeOwners(owners, owner));
  if (!shorts || shorts === "—") return null;
  return (
    <span
      className="ml-1.5 inline-block rounded border border-[var(--line)] bg-[var(--panel-muted)] px-1 py-0.5 text-caption font-medium uppercase text-[var(--ink)]"
      title={shorts}
    >
      {shorts}
    </span>
  );
}
