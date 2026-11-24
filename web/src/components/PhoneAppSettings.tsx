"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import {
  canPromptInstall,
  isIosDevice,
  isSecurePwaContext,
  isStandaloneDisplay,
  onInstallAvailability,
  promptInstall,
  registerAppServiceWorker,
  subscribeThisDevice,
  supportsWebPush,
  unsubscribeThisDevice,
  watchInstallPrompt,
} from "@/lib/pwa-client";

type DeviceSettings = {
  homeScreenAuto: boolean;
  webPushEnabled: boolean;
  vapidPublicKey: string;
};

function SwitchRow({
  checked,
  disabled,
  label,
  hint,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  hint: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-50",
          checked ? "bg-[var(--accent)]" : "bg-[var(--line)]",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform",
            checked ? "left-4" : "left-0.5",
          )}
        />
      </button>
    </div>
  );
}

export function PhoneAppSettings() {
  const [settings, setSettings] = useState<DeviceSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [installed, setInstalled] = useState(false);
  const [installReady, setInstallReady] = useState(false);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    watchInstallPrompt();
    setInstalled(isStandaloneDisplay());
    setIos(isIosDevice());
    setInstallReady(canPromptInstall());
    return onInstallAvailability(() => {
      setInstalled(isStandaloneDisplay());
      setInstallReady(canPromptInstall());
    });
  }, []);

  useEffect(() => {
    let alive = true;
    void fetch("/api/device-settings")
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as
          | (DeviceSettings & { error?: string })
          | null;
        if (!alive) return;
        if (!res.ok || !data || data.error) {
          setError(data?.error || "Не удалось загрузить настройки телефона");
          return;
        }
        setSettings({
          homeScreenAuto: data.homeScreenAuto,
          webPushEnabled: data.webPushEnabled,
          vapidPublicKey: data.vapidPublicKey,
        });
        if (
          data.webPushEnabled &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          void subscribeThisDevice(data.vapidPublicKey).catch(() => {});
        }
      })
      .catch(() => {
        if (alive) setError("Нет связи с CRM");
      });
    return () => {
      alive = false;
    };
  }, []);

  async function patch(body: Partial<Pick<DeviceSettings, "homeScreenAuto" | "webPushEnabled">>) {
    const res = await fetch("/api/device-settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as
      | (DeviceSettings & { error?: string })
      | null;
    if (!res.ok || !data || data.error) {
      throw new Error(data?.error || "Не удалось сохранить");
    }
    setSettings({
      homeScreenAuto: data.homeScreenAuto,
      webPushEnabled: data.webPushEnabled,
      vapidPublicKey: data.vapidPublicKey,
    });
    return data;
  }

  async function setHomeScreen(next: boolean) {
    if (!settings) return;
    setBusy(true);
    setError("");
    setNote("");
    try {
      await patch({ homeScreenAuto: next });
      if (next && !isStandaloneDisplay()) {
        const outcome = await promptInstall();
        if (outcome === "accepted") setNote("Иконка добавляется на экран");
        else if (isIosDevice()) {
          setNote("На iPhone: «Поделиться», затем «На экран „Домой“».");
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить");
    } finally {
      setBusy(false);
    }
  }

  async function setPush(next: boolean) {
    if (!settings) return;
    setBusy(true);
    setError("");
    setNote("");
    try {
      if (!next) {
        await unsubscribeThisDevice();
        await patch({ webPushEnabled: false });
        setNote("Пуши выключены на всех устройствах");
        return;
      }
      if (!isSecurePwaContext()) {
        setError("Пуши работают только по HTTPS или на localhost");
        return;
      }
      if (!supportsWebPush()) {
        setError("Этот браузер не поддерживает пуш-уведомления");
        return;
      }
      if (isIosDevice() && !isStandaloneDisplay()) {
        setError("На iPhone сначала добавьте CRM на экран «Домой» и откройте её с иконки");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setError("Браузер не разрешил уведомления. Включите их в настройках сайта");
        return;
      }
      const saved = await patch({ webPushEnabled: true });
      await subscribeThisDevice(saved.vapidPublicKey);
      setNote("Пуши включены на этом устройстве");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось включить пуши");
      await patch({ webPushEnabled: false }).catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  async function installNow() {
    setError("");
    setNote("");
    const outcome = await promptInstall();
    if (outcome === "accepted") {
      setNote("Иконка добавляется на экран");
      return;
    }
    if (outcome === "unavailable" && isIosDevice()) {
      setNote("На iPhone: «Поделиться», затем «На экран „Домой“».");
      return;
    }
    if (outcome === "unavailable") {
      setNote("Браузер пока не предлагает установку. Откройте CRM в Chrome или Safari на телефоне.");
    }
  }

  return (
    <div className="space-y-4 p-4">
      {!settings && !error ? (
        <p className="text-sm text-[var(--muted)]">Загрузка…</p>
      ) : null}
      {settings ? (
        <>
          <SwitchRow
            checked={settings.homeScreenAuto}
            disabled={busy}
            label="На главный экран"
            hint="На телефоне CRM сама предложит добавить иконку. На iPhone это «Поделиться», затем «На экран „Домой“»."
            onChange={(next) => void setHomeScreen(next)}
          />
          <SwitchRow
            checked={settings.webPushEnabled}
            disabled={busy}
            label="Пуш-уведомления"
            hint="Назначения, задачи, счета и сообщения приходят, даже если CRM закрыта. На iPhone пуш работает после установки на главный экран."
            onChange={(next) => void setPush(next)}
          />
          <div className="flex flex-wrap items-center gap-2">
            {installed ? (
              <p className="text-xs text-[var(--muted)]">CRM открыта с главного экрана</p>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  void registerAppServiceWorker();
                  void installNow();
                }}
              >
                {installReady ? "Добавить сейчас" : "Как добавить"}
              </Button>
            )}
          </div>
        </>
      ) : null}
      {note ? <p className="text-xs text-[var(--muted)]">{note}</p> : null}
      {error ? <p className="text-xs text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
