import type { PublicBrand } from "./brand-public";

export const BRAND_UPDATED = "crm-brand-updated";

/** Point the browser tab at the current mini icon without a reload.
 *  Links in <head> belong to React — only the href changes, the node stays. */
export function applyBrandIcon(href: string) {
  if (typeof document === "undefined" || !href) return;
  const existing = document.querySelectorAll<HTMLLinkElement>(
    'link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]',
  );
  if (existing.length > 0) {
    existing.forEach((link) => {
      link.href = href;
    });
    return;
  }
  for (const rel of ["icon", "shortcut icon", "apple-touch-icon"] as const) {
    const link = document.createElement("link");
    link.rel = rel;
    link.href = href;
    document.head.appendChild(link);
  }
}

export function publishBrand(brand: PublicBrand) {
  applyBrandIcon(brand.iconUrl);
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(BRAND_UPDATED, { detail: brand }));
}
