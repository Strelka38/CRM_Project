/** 0 — панель скрыта. Ключ читает и boot-скрипт до первой отрисовки. */
export const SIDEBAR_STORAGE_KEY = "bs-crm-sidebar";

export const SIDEBAR_BOOT_SCRIPT = `(function(){try{if(localStorage.getItem(${JSON.stringify(SIDEBAR_STORAGE_KEY)})==="0")document.documentElement.dataset.sidebar="0"}catch(e){}})();`;

export function persistSidebarOpen(open: boolean) {
  const root = document.documentElement;
  if (open) delete root.dataset.sidebar;
  else root.dataset.sidebar = "0";
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, open ? "1" : "0");
  } catch {
    /* приватный режим */
  }
}
