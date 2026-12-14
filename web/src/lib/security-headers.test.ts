import assert from "node:assert/strict";
import nextConfig, { securityHeaders } from "../../next.config";

function value(
  headers: { key: string; value: string }[],
  key: string,
) {
  return headers.find((header) => header.key === key)?.value ?? "";
}

const prod = securityHeaders("production");
const dev = securityHeaders("development");
const prodCsp = value(prod, "Content-Security-Policy-Report-Only");
const devCsp = value(dev, "Content-Security-Policy-Report-Only");

assert.equal(value(prod, "Content-Security-Policy"), "");
assert.equal(value(dev, "Content-Security-Policy"), "");
assert.match(prodCsp, /default-src 'self'/);
assert.match(prodCsp, /script-src 'self' 'unsafe-inline'/);
assert.doesNotMatch(prodCsp, /unsafe-eval/);
assert.match(prodCsp, /style-src 'self' 'unsafe-inline'/);
assert.match(prodCsp, /img-src 'self' data: blob:/);
assert.match(prodCsp, /connect-src 'self' blob:/);
assert.doesNotMatch(prodCsp, /ws:/);
assert.match(prodCsp, /frame-src 'self' blob:/);
assert.match(prodCsp, /worker-src 'self'/);
assert.match(prodCsp, /object-src 'self'/);
assert.match(prodCsp, /frame-ancestors 'self'/);
assert.match(devCsp, /unsafe-eval/);
assert.match(devCsp, /connect-src 'self' blob: ws: wss:/);

assert.equal(value(prod, "X-Content-Type-Options"), "nosniff");
assert.equal(value(prod, "Referrer-Policy"), "strict-origin-when-cross-origin");
assert.equal(value(prod, "X-Frame-Options"), "SAMEORIGIN");
assert.match(value(prod, "Permissions-Policy"), /camera=\(self\)/);
assert.match(value(prod, "Permissions-Policy"), /microphone=\(\)/);
assert.match(value(prod, "Strict-Transport-Security"), /max-age=15552000/);
assert.equal(value(dev, "Strict-Transport-Security"), "");

async function main() {
if (!nextConfig.headers) throw new Error("headers() missing");
const routes = await nextConfig.headers();
const all = routes.find((route) => route.source === "/:path*");
const sw = routes.find((route) => route.source === "/sw.js");
assert.ok(all);
assert.equal(value(all.headers, "X-Frame-Options"), "SAMEORIGIN");
assert.match(
  value(all.headers, "Content-Security-Policy-Report-Only"),
  /connect-src 'self' blob:/,
);
assert.ok(sw);
assert.equal(value(sw.headers, "Service-Worker-Allowed"), "/");
assert.match(value(sw.headers, "Cache-Control"), /no-store/);
}

void main();
