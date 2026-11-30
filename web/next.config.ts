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
