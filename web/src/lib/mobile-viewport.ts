"use client";

import { useEffect } from "react";

const NARROW_MQ = "(max-width: 767px)";

export function mobileChromeActive(): boolean {
  if (typeof document === "undefined") return false;
  const layout = document.documentElement.dataset.layout;
  if (layout === "desktop") return false;
  if (layout === "mobile") return true;
  return window.matchMedia(NARROW_MQ).matches;
}

export function isTextEntry(el: EventTarget | null): boolean {
  if (typeof HTMLElement === "undefined") return false;
  if (!(el instanceof HTMLElement)) return false;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    return true;
  }
  if (el.isContentEditable) return true;
  if (!(el instanceof HTMLInputElement)) return false;
  return ![
    "button",
    "submit",
    "reset",
    "checkbox",
    "radio",
    "file",
    "hidden",
    "range",
    "color",
  ].includes(el.type);
}

/** Ниже этого экран не считаем клавиатурой: дрожание адресной строки и каретки. */
const KEYBOARD_MIN_PX = 80;
/** Мелкие шаги анимации клавиатуры не переписывают высоту оболочки. */
const HEIGHT_STEP_PX = 12;

/**
 * Высота видимой области, когда клавиатура реально открыта.
 * null — клавиатуры нет, оболочка остаётся на 100lvh.
 */
export function keyboardVisualHeight(
  restHeight: number,
  visualHeight: number,
): number | null {
  const next = Math.round(visualHeight);
  if (Math.round(restHeight) - next < KEYBOARD_MIN_PX) return null;
  return next;
}

/** Стоит ли записать новую высоту. Пока значение то же — не трогаем layout. */
export function visualHeightSettled(
  prev: number | null,
  next: number | null,
): boolean {
  if (prev === next) return false;
  if (prev == null || next == null) return true;
  return Math.abs(prev - next) >= HEIGHT_STEP_PX;
}

/** Насколько прокрутить предка, чтобы низ/верх поля попал в видимую полосу. */
export function scrollDeltaToReveal(
  top: number,
  bottom: number,
  visibleTop: number,
  visibleBottom: number,
): number {
  if (bottom > visibleBottom) return Math.round(bottom - visibleBottom);
  if (top < visibleTop) return Math.round(top - visibleTop);
  return 0;
}

function canScrollY(node: HTMLElement): boolean {
  if (node === document.body || node === document.documentElement) return false;
  const oy = getComputedStyle(node).overflowY;
  if (oy !== "auto" && oy !== "scroll" && oy !== "overlay") return false;
  return node.scrollHeight > node.clientHeight + 1;
}

function revealFocused(el: HTMLElement) {
  const vv = window.visualViewport;
  const margin = 16;
  const visibleTop = (vv?.offsetTop ?? 0) + margin;
  const visibleBottom =
    (vv?.offsetTop ?? 0) + (vv?.height ?? window.innerHeight) - margin;
  let node: HTMLElement | null = el.parentElement;
  for (let i = 0; node && i < 16; i += 1) {
    if (canScrollY(node)) {
      const rect = el.getBoundingClientRect();
      const delta = scrollDeltaToReveal(
        rect.top,
        rect.bottom,
        visibleTop,
        visibleBottom,
      );
      if (delta !== 0) node.scrollTop += delta;
    }
    if (node === document.body) break;
    node = node.parentElement;
  }
}

/**
 * Нижнее меню — position:fixed к низу экрана.
 * Пока фокус в поле, оболочку ужимаем до visual viewport один раз на открытие
 * клавиатуры: iOS на каждую букву двигает visual viewport, и сброс scrollTop
 * в ответ прячет строку ввода и трясёт экран.
 * document-scroll сбрасываем только когда поля уже нет.
 */
export function useMobileViewportLock() {
  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia(NARROW_MQ);
    let restHeight = Math.round(
      window.visualViewport?.height ?? window.innerHeight,
    );
    let lockedHeight: number | null = null;
    let revealTimer = 0;
    let blurTimer = 0;

    function measureBar() {
      const bar = document.querySelector(".app-bottombar");
      if (!(bar instanceof HTMLElement)) return;
      const next = `${Math.round(bar.offsetHeight)}px`;
      if (root.style.getPropertyValue("--app-bottom-inset").trim() !== next) {
        root.style.setProperty("--app-bottom-inset", next);
      }
    }

    function clearKeyboard() {
      lockedHeight = null;
      root.classList.remove("app-keyboard-open", "app-keyboard-inset");
      root.style.removeProperty("--vv-height");
      if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
      const vv = window.visualViewport;
      if (vv) restHeight = Math.round(vv.height);
      measureBar();
    }

    function scheduleReveal() {
      window.clearTimeout(revealTimer);
      if (!mobileChromeActive()) return;
      revealTimer = window.setTimeout(() => {
        const el = document.activeElement;
        if (!(el instanceof HTMLElement) || !isTextEntry(el)) return;
        const current = window.visualViewport;
        if (current && (current.offsetTop > 1 || window.scrollY > 1)) {
          window.scrollTo(0, 0);
        }
        revealFocused(el);
      }, 80);
    }

    function syncViewport() {
      if (!mobileChromeActive()) {
        root.classList.remove("app-vv-lock", "app-keyboard-open", "app-keyboard-inset");
        root.style.removeProperty("--app-bottom-inset");
        root.style.removeProperty("--vv-height");
        lockedHeight = null;
        return;
      }
      root.classList.add("app-vv-lock");
      const typing = isTextEntry(document.activeElement);
      root.classList.toggle("app-keyboard-open", typing);
      if (!typing) {
        if (lockedHeight != null) clearKeyboard();
        else {
          const current = window.visualViewport;
          if (current) restHeight = Math.round(current.height);
          measureBar();
        }
        return;
      }

      if (root.style.getPropertyValue("--app-bottom-inset").trim() !== "0px") {
        root.style.setProperty("--app-bottom-inset", "0px");
      }

      const vv = window.visualViewport;
      if (!vv) return;
      const next = keyboardVisualHeight(restHeight, vv.height);
      if (!visualHeightSettled(lockedHeight, next)) return;
      lockedHeight = next;
      if (next == null) {
        root.classList.remove("app-keyboard-inset");
        root.style.removeProperty("--vv-height");
      } else {
        root.style.setProperty("--vv-height", `${next}px`);
        root.classList.add("app-keyboard-inset");
      }
      scheduleReveal();
    }

    function onViewportScroll() {
      if (isTextEntry(document.activeElement)) return;
      if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
    }

    function onFocusIn() {
      window.clearTimeout(blurTimer);
      if (!isTextEntry(document.activeElement)) return;
      syncViewport();
      scheduleReveal();
    }

    function onFocusOut() {
      window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(() => {
        if (isTextEntry(document.activeElement)) return;
        syncViewport();
      }, 120);
    }

    const vv = window.visualViewport;
    vv?.addEventListener("resize", syncViewport);
    vv?.addEventListener("scroll", onViewportScroll);
    window.addEventListener("resize", syncViewport);
    window.addEventListener("orientationchange", syncViewport);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    window.addEventListener("pageshow", syncViewport);
    window.addEventListener("bs-crm-viewport-pin", syncViewport);
    document.addEventListener("visibilitychange", syncViewport);
    mq.addEventListener("change", syncViewport);
    const mo = new MutationObserver(syncViewport);
    mo.observe(root, {
      attributes: true,
      attributeFilter: ["data-layout"],
    });
    syncViewport();

    return () => {
      vv?.removeEventListener("resize", syncViewport);
      vv?.removeEventListener("scroll", onViewportScroll);
      window.removeEventListener("resize", syncViewport);
      window.removeEventListener("orientationchange", syncViewport);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      window.removeEventListener("pageshow", syncViewport);
      window.removeEventListener("bs-crm-viewport-pin", syncViewport);
      document.removeEventListener("visibilitychange", syncViewport);
      mq.removeEventListener("change", syncViewport);
      mo.disconnect();
      window.clearTimeout(revealTimer);
      window.clearTimeout(blurTimer);
      root.classList.remove("app-vv-lock", "app-keyboard-open", "app-keyboard-inset");
      root.style.removeProperty("--app-bottom-inset");
      root.style.removeProperty("--vv-height");
    };
  }, []);
}
