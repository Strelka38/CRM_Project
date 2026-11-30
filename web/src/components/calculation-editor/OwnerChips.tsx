import { CATALOG_OWNERS, type CatalogOwnerValue } from "@/lib/catalog-owner";

/** Плашки ШМ / ДК / NE в порядке справочника. */
export function OwnerChips({ owners }: { owners: CatalogOwnerValue[] }) {
  return CATALOG_OWNERS.filter((o) => owners.includes(o.value)).map((o) => (
    <span
      key={o.value}
      title={o.label}
      className="rounded border border-[var(--solid)] bg-[var(--solid)] px-1.5 py-0.5 text-caption font-medium uppercase text-[var(--on-solid)]"
    >
      {o.short}
    </span>
  ));
}
