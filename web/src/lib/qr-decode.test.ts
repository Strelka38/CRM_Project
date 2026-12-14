import assert from "node:assert/strict";
import QRCode from "qrcode";
import { decodeQrRgba } from "./qr-decode";

function paintQr(text: string): { data: Uint8ClampedArray; size: number } {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const modules = qr.modules.size;
  const scale = 8;
  const quiet = 4;
  const size = (modules + quiet * 2) * scale;
  const data = new Uint8ClampedArray(size * size * 4);
  data.fill(255);
  for (let row = 0; row < modules; row++) {
    for (let col = 0; col < modules; col++) {
      if (!qr.modules.get(row, col)) continue;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const x = (col + quiet) * scale + dx;
          const y = (row + quiet) * scale + dy;
          const i = (y * size + x) * 4;
          data[i] = 0;
          data[i + 1] = 0;
          data[i + 2] = 0;
          data[i + 3] = 255;
        }
      }
    }
  }
  return { data, size };
}

const payload = "https://crm.example/q/tokenValue01";
const painted = paintQr(payload);
assert.equal(decodeQrRgba(painted.data, painted.size, painted.size), payload);
assert.equal(decodeQrRgba(new Uint8ClampedArray(16), 2, 2), null);
assert.equal(decodeQrRgba(painted.data, 0, 0), null);
