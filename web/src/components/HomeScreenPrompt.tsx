"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
  canPromptInstall,
  isIosDevice,
  isPhoneUi,
  isStandaloneDisplay,
  onInstallAvailability,
  promptInstall,
  registerAppServiceWorker,
  subscribeThisDevice,
  watchInstallPrompt,
} from "@/lib/pwa-client";

type DeviceSettings = {
  homeScreenAuto: boolean;
  webPushEnabled: boolean;
  vapidPublicKey: string;
};

export function HomeScreenPrompt() {
  const [settings, setSettings] = useState<DeviceSettings | null>(null);
  const [phone, setPhone] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [installReady, setInstallReady] = useState(false);
  const [ios, setIos] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    watchInstallPrompt();
    void registerAppServiceWorker();
    const sync = () => {
      setPhone(isPhoneUi());
      setInstalled(isStandaloneDisplay());
      setInstallReady(canPromptInstall());
      setIos(isIosDevice());
    };
    sync();
    const detach = onInstallAvailability(sync);
    const mq = window.matchMedia("(max-width: 900px)");
    mq.addEventListener("change", sync);
    const layout = new MutationObserver(sync);
    layout.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-layout"],
    });
    return () => {
      detach();
      mq.removeEventListener("change", sync);
      layout.disconnect();
    };
  }, []);

  useEffect(() => {
    let alive = true;
    void fetch("/api/device-settings")
      .then(async (res) => {
        if (!res.ok || !alive) return;
        const data = (await res.json().catch(() => null)) as DeviceSettings | null;
        if (!data || !alive) return;
        setSettings(data);
        if (
          data.webPushEnabled &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          void subscribeThisDevice(data.vapidPublicKey).catch(() => {});
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  async function dismiss() {
    setBusy(true);
    setSettings((prev) => (prev ? { ...prev, homeScreenAuto: false } : prev));
    await fetch("/api/device-settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ homeScreenAuto: false }),
    }).catch(() => {});
    setBusy(false);
  }

  async function install() {
    setBusy(true);
    await promptInstall();
    setBusy(false);
  }

  const show = Boolean(settings?.homeScreenAuto) && phone && !installed;

  if (!show) return null;

  return (
    <div className="pwa-install-banner" role="dialog" aria-label="Установка CRM">
      <div className="min-w-0">
        <p className="text-sm font-medium">Добавить CRM на экран</p>
        <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
          {ios
            ? "Нажмите «Поделиться», затем «На экран „Домой“». После этого можно включить пуши в профиле."
            : "Иконка на главном экране открывает CRM как приложение."}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {installReady ? (
          <Button type="button" size="sm" disabled={busy} onClick={() => void install()}>
            Добавить
          </Button>
        ) : null}
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void dismiss()}>
          Больше не предлагать
        </Button>
      </div>
    </div>
  );
}
