import jsQR from "jsqr";

/** QR из кадра RGBA. Пустая картинка и «нет кода» — null. */
export function decodeQrRgba(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  invert = false,
): string | null {
  if (width < 1 || height < 1 || data.length < width * height * 4) return null;
  const code = jsQR(data, width, height, {
    inversionAttempts: invert ? "attemptBoth" : "dontInvert",
  });
  const value = code?.data.trim();
  return value || null;
}
