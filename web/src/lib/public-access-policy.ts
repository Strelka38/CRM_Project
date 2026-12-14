/**
 * Политика публичных поверхностей этапа «кабинет / QR»:
 * cookie кабинета и скачивание документов оборудования.
 * Карточка `/q` и ссылка `/kp` здесь не закрываются.
 */

export type CookieTransport = {
  protocol: string;
  forwardedProto?: string | null;
};

export type StaffSessionView = {
  userId: string | null;
  active: boolean;
};

const CLIENT_SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30;

function firstForwardedProto(value: string | null | undefined): string {
  return (value ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
}

/**
 * Secure только когда браузер пришёл по HTTPS.
 * За Caddy это `X-Forwarded-Proto: https`, даже если Next видит внутренний http.
 * Локальный http (dev, LAN) — без флага, иначе браузер не сохранит cookie.
 */
export function clientSessionCookieSecure(transport: CookieTransport): boolean {
  const forwarded = firstForwardedProto(transport.forwardedProto);
  if (forwarded === "https") return true;
  if (forwarded === "http") return false;
  return transport.protocol.replace(/:$/, "").toLowerCase() === "https";
}

export function clientSessionCookieOptions(
  transport: CookieTransport,
  maxAge = CLIENT_SESSION_MAX_AGE_SEC,
) {
  return {
    httpOnly: true as const,
    sameSite: "lax" as const,
    path: "/",
    secure: clientSessionCookieSecure(transport),
    maxAge,
  };
}

/** Скачивание документов по QR — только живая сессия сотрудника. */
export function canDownloadQrEquipmentDocument(viewer: StaffSessionView): boolean {
  return Boolean(viewer.userId) && viewer.active;
}

/**
 * Без сессии список и ссылки не отдаются.
 * `locked` — карточка показывает, что документы есть только сотруднику,
 * и не пишет «Нет файлов».
 */
export function presentQrEquipmentDocuments<T>(
  documents: readonly T[],
  viewer: StaffSessionView,
): { documents: T[]; locked: boolean } {
  if (!canDownloadQrEquipmentDocument(viewer)) {
    return { documents: [], locked: true };
  }
  return { documents: [...documents], locked: false };
}
