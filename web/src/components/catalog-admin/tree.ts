import type { Category } from "./types";

/** `a/b/c` → [`a`, `a/b`]. */
export function ancestorPaths(path: string): string[] {
  const parts = path.split("/");
  const result: string[] = [];
  for (let i = 1; i < parts.length; i++) {
    result.push(parts.slice(0, i).join("/"));
  }
  return result;
}

/** Разделы по parentId (null — корни), в исходном порядке. */
export function groupCategoriesByParent(
  categories: Category[],
): Map<string | null, Category[]> {
  const map = new Map<string | null, Category[]>();
  for (const c of categories) {
    const key = c.parentId;
    const list = map.get(key) ?? [];
    list.push(c);
    map.set(key, list);
  }
  return map;
}

/** Путь после переименования раздела `from` → `to`; чужие пути не меняются. */
export function rebaseCategoryPath(path: string, from: string, to: string): string {
  if (path === from) return to;
  if (path.startsWith(from + "/")) return to + path.slice(from.length);
  return path;
}
