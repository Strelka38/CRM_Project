/**
 * Runtime checks for production secrets.
 * Used by prisma/seed.ts; mirrored in docker/prod-secrets.sh for entrypoint.
 *
 * AUTH_SECRET: every production start (entrypoint).
 * Bootstrap password: only when seed creates the first admin.
 */

export const AUTH_SECRET_MIN_LENGTH = 32;
export const BOOTSTRAP_PASSWORD_MIN_LENGTH = 8;

/** Local seed fallback (never used when BOOTSTRAP_MODE=prod). */
export const LOCAL_DEFAULT_BOOTSTRAP_PASSWORD = "manager123";

/** Known-bad / placeholder AUTH_SECRET values (exact match). */
const FORBIDDEN_AUTH_SECRETS = new Set([
  "build-time-placeholder-not-used-at-runtime",
  "dev-secret-change-me-in-production-32chars",
  "generate-a-long-random-string",
  "changeme",
  "secret",
  "password",
]);

/** Passwords that must never be used when BOOTSTRAP_MODE=prod. */
const WEAK_BOOTSTRAP_PASSWORDS = new Set([
  "manager123",
  "changeme",
  "password",
  "admin",
  "admin123",
  "12345678",
  "qwerty",
  "qwerty123",
  "secret",
  "password123",
]);

export function isForbiddenAuthSecret(secret: string): boolean {
  return FORBIDDEN_AUTH_SECRETS.has(secret);
}

export function isWeakBootstrapPassword(password: string): boolean {
  const p = password.trim();
  if (p.length < BOOTSTRAP_PASSWORD_MIN_LENGTH) return true;
  return WEAK_BOOTSTRAP_PASSWORDS.has(p.toLowerCase());
}

export function assertAuthSecret(
  secret: string | undefined | null,
): string {
  const s = (secret ?? "").trim();
  if (!s) {
    throw new Error(
      "AUTH_SECRET is required in production (set a long random value in .env)",
    );
  }
  if (s.length < AUTH_SECRET_MIN_LENGTH) {
    throw new Error(
      `AUTH_SECRET must be at least ${AUTH_SECRET_MIN_LENGTH} characters`,
    );
  }
  if (isForbiddenAuthSecret(s)) {
    throw new Error(
      "AUTH_SECRET is a known placeholder — generate a new random secret",
    );
  }
  return s;
}

/**
 * Docker image sets NODE_ENV=production. Installers also set BOOTSTRAP_MODE=prod.
 * Either one is enough to refuse the local demo seed.
 */
export function isProductionLike(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === "production" || env.BOOTSTRAP_MODE === "prod";
}

export type SeedMode = "production-bootstrap" | "local-demo";

export function seedMode(env: NodeJS.ProcessEnv = process.env): SeedMode {
  return isProductionLike(env) ? "production-bootstrap" : "local-demo";
}

export const PRODUCTION_DEMO_EMAIL_ERROR =
  "BOOTSTRAP_MANAGER_EMAIL must not be a @local.test demo address in production";

export const PRODUCTION_EMAIL_REQUIRED_ERROR =
  "BOOTSTRAP_MANAGER_EMAIL is required to create the first admin";

export type ProductionAdminPlan = "create" | "keep" | "skip" | "fail";

/**
 * Repeat-safe admin bootstrap.
 * keep — this email already exists; do not touch the password.
 * create — empty database and a real email.
 * skip — database already has users, but this email is absent or unset.
 * fail — empty database with no email, or a demo @local.test address that is not already a user.
 */
export function productionAdminPlan(input: {
  email: string | null;
  emailExists: boolean;
  userCount: number;
}): ProductionAdminPlan {
  const email = input.email?.trim() || null;
  const demo = !!email && email.toLowerCase().endsWith("@local.test");
  if (demo) {
    return input.emailExists ? "keep" : "fail";
  }
  if (!email) {
    return input.userCount > 0 ? "skip" : "fail";
  }
  if (input.emailExists) return "keep";
  if (input.userCount > 0) return "skip";
  return "create";
}

export function productionAdminFailError(email: string | null): string {
  const value = email?.trim() || "";
  if (value.toLowerCase().endsWith("@local.test")) {
    return PRODUCTION_DEMO_EMAIL_ERROR;
  }
  return PRODUCTION_EMAIL_REQUIRED_ERROR;
}

/** Prod specialties: create missing rows only. Local demo still upserts rates. */
export function specialtyBootstrapAction(
  exists: boolean,
  mode: SeedMode,
): "create" | "keep" | "upsert" {
  if (mode === "production-bootstrap") return exists ? "keep" : "create";
  return "upsert";
}

/**
 * Password for the first admin.
 * Local seed: BOOTSTRAP_MANAGER_PASSWORD or manager123.
 * Production (NODE_ENV=production or BOOTSTRAP_MODE=prod): required, no default,
 * rejects demo/weak values.
 * Call only when actually creating the first admin — not on later starts.
 */
export function resolveBootstrapManagerPassword(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const raw = env.BOOTSTRAP_MANAGER_PASSWORD;
  const has = raw != null && String(raw).trim() !== "";
  if (!has) {
    if (isProductionLike(env)) {
      throw new Error(
        "BOOTSTRAP_MANAGER_PASSWORD is required (no default password)",
      );
    }
    return LOCAL_DEFAULT_BOOTSTRAP_PASSWORD;
  }
  const password = String(raw);
  if (isProductionLike(env) && isWeakBootstrapPassword(password)) {
    throw new Error(
      "BOOTSTRAP_MANAGER_PASSWORD is too weak for production (min 8 chars, not a demo default)",
    );
  }
  return password;
}

/** Every production-like start: AUTH_SECRET only. Bootstrap password is seed-time. */
export function assertProdRuntimeSecrets(
  env: NodeJS.ProcessEnv = process.env,
): void {
  if (!isProductionLike(env)) return;

  assertAuthSecret(env.AUTH_SECRET || env.NEXTAUTH_SECRET);
}
