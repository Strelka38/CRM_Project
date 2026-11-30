import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/*
 * Шкала кегля из globals.css (@theme: --text-caption, --text-dense, …).
 * Без этого tailwind-merge считает text-caption цветом и выбрасывает его,
 * как только рядом стоит text-[var(--muted)].
 */
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["caption", "dense", "title", "h1", "display"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return merge(clsx(inputs));
}
