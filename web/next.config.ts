import type { NextConfig } from "next";

const isDockerBuild = process.env.DOCKER_BUILD === "1";
/**
 * Set only where `next typegen && tsc --noEmit` already ran as its own step
 * (Dockerfile), so the 2–4 GB VPS never holds tsc and webpack in memory at
 * once. Type errors still fail the build — in that earlier step.
 */
const typecheckDoneSeparately = process.env.NEXT_TYPECHECK_DONE === "1";
/** Cap workers on tiny VPS builds (2 vCPU) to cut thrashing / swap. */
const dockerCpus = Math.max(
  1,
  Number(process.env.DOCKER_BUILD_CPUS || 1) || 1,
);

const allowedDevOrigins = [
  "localhost",
  "127.0.0.1",
  // Home Wi‑Fi. Next 16 403s /_next from any other Host, so the login HTML
  // paints and buttons do nothing. DHCP moves the Mac between .101 and .102.
  "192.168.*.*",
  ...(process.env.ALLOWED_DEV_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
];

/**
 * Headers for every response.
 * Public /kp renders a blob PDF through pdf.js (`/api/pdf-worker`) and fetches
 * that blob URL. Quote PDF previews are same-origin iframes. QR scan uses the
 * camera on this origin, and QR images are data: URLs.
 * CSP stays report-only: the root layout boots with inline scripts, and the
 * pdf.js worker may still need wasm or a blob worker. Enforce only after the
 * report-only console is quiet.
 */
export function securityHeaders(nodeEnv: string | undefined = process.env.NODE_ENV) {
  const production = nodeEnv === "production";
  const csp = [
    "default-src 'self'",
    production
      ? "script-src 'self' 'unsafe-inline'"
      : "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    production
      ? "connect-src 'self' blob:"
      : "connect-src 'self' blob: ws: wss:",
    "frame-src 'self' blob:",
    "media-src 'self' blob:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join("; ");

  const headers: { key: string; value: string }[] = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "SAMEORIGIN" },
    {
      key: "Permissions-Policy",
      value: "camera=(self), microphone=(), geolocation=(), payment=()",
    },
    { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
    { key: "Content-Security-Policy-Report-Only", value: csp },
  ];
  if (production) {
    headers.push({
      key: "Strict-Transport-Security",
      value: "max-age=15552000",
    });
  }
  return headers;
}

const nextConfig: NextConfig = {
  output: "standalone",
  // LAN phone testing: Next 16 blocks unknown Host in dev (scripts / login POST / HMR).
  allowedDevOrigins,
  // Silence Next 16 Turbopack vs webpack-config conflict in `next dev`
  turbopack: {},
  typescript: {
    ignoreBuildErrors: typecheckDoneSeparately,
  },
  serverExternalPackages: [
    "@prisma/client",
    "prisma",
    "exceljs",
    "bcryptjs",
    "jspdf",
    "jspdf-autotable",
    "qrcode",
    "web-push",
  ],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders(),
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
  async rewrites() {
    return [{ source: "/favicon.ico", destination: "/api/brand/favicon" }];
  },
  experimental: {
    // JSON/catalog backups from prod are often > 10MB; truncated multipart
    // then fails as "Failed to parse body as FormData".
    proxyClientMaxBodySize: "50mb",
    ...(isDockerBuild
      ? {
          cpus: dockerCpus,
          webpackMemoryOptimizations: true,
        }
      : {}),
  },
  // Only for Docker `next build --webpack` — keep out of local Turbopack dev
  ...(isDockerBuild
    ? {
        webpack: (config: { parallelism?: number }) => {
          config.parallelism = dockerCpus;
          return config;
        },
      }
    : {}),
};

export default nextConfig;
