import assert from "node:assert/strict";
import {
  AUTH_SECRET_MIN_LENGTH,
  LOCAL_DEFAULT_BOOTSTRAP_PASSWORD,
  PRODUCTION_DEMO_EMAIL_ERROR,
  PRODUCTION_EMAIL_REQUIRED_ERROR,
  assertAuthSecret,
  assertProdRuntimeSecrets,
  isForbiddenAuthSecret,
  isProductionLike,
  isWeakBootstrapPassword,
  productionAdminFailError,
  productionAdminPlan,
  resolveBootstrapManagerPassword,
  seedMode,
  specialtyBootstrapAction,
} from "./prod-secrets";

assert.equal(isForbiddenAuthSecret("build-time-placeholder-not-used-at-runtime"), true);
assert.equal(isForbiddenAuthSecret("a".repeat(AUTH_SECRET_MIN_LENGTH)), false);

assert.equal(isWeakBootstrapPassword("manager123"), true);
assert.equal(isWeakBootstrapPassword("changeme"), true);
assert.equal(isWeakBootstrapPassword("short"), true);
assert.equal(isWeakBootstrapPassword("solid-pass-9x"), false);

assert.throws(() => assertAuthSecret(""), /required/);
assert.throws(() => assertAuthSecret("too-short"), /at least/);
assert.throws(
  () => assertAuthSecret("build-time-placeholder-not-used-at-runtime"),
  /placeholder/,
);
assert.equal(
  assertAuthSecret("x".repeat(AUTH_SECRET_MIN_LENGTH)),
  "x".repeat(AUTH_SECRET_MIN_LENGTH),
);

assert.equal(
  resolveBootstrapManagerPassword({ NODE_ENV: "development" }),
  LOCAL_DEFAULT_BOOTSTRAP_PASSWORD,
);
assert.equal(
  resolveBootstrapManagerPassword({
    NODE_ENV: "development",
    BOOTSTRAP_MANAGER_PASSWORD: "manager123",
  }),
  "manager123",
);
assert.throws(
  () =>
    resolveBootstrapManagerPassword({
      NODE_ENV: "test",
      BOOTSTRAP_MODE: "prod",
    }),
  /required \(no default/,
);
assert.throws(
  () =>
    resolveBootstrapManagerPassword({
      NODE_ENV: "development",
      BOOTSTRAP_MODE: "prod",
      BOOTSTRAP_MANAGER_PASSWORD: "manager123",
    }),
  /too weak/,
);
assert.equal(
  resolveBootstrapManagerPassword({
    NODE_ENV: "development",
    BOOTSTRAP_MODE: "prod",
    BOOTSTRAP_MANAGER_PASSWORD: "correct-horse-battery",
  }),
  "correct-horse-battery",
);
assert.throws(
  () => resolveBootstrapManagerPassword({ NODE_ENV: "production" }),
  /required \(no default/,
);
assert.throws(
  () =>
    resolveBootstrapManagerPassword({
      NODE_ENV: "production",
      BOOTSTRAP_MANAGER_PASSWORD: "manager123",
    }),
  /too weak/,
);
assert.equal(
  resolveBootstrapManagerPassword({
    NODE_ENV: "production",
    BOOTSTRAP_MANAGER_PASSWORD: "correct-horse-battery",
  }),
  "correct-horse-battery",
);

assert.equal(isProductionLike({ NODE_ENV: "test" }), false);
assert.equal(isProductionLike({ NODE_ENV: "development" }), false);
assert.equal(isProductionLike({ NODE_ENV: "production" }), true);
assert.equal(
  isProductionLike({ NODE_ENV: "test", BOOTSTRAP_MODE: "prod" }),
  true,
);
assert.equal(seedMode({ NODE_ENV: "production" }), "production-bootstrap");
assert.equal(seedMode({ NODE_ENV: "test" }), "local-demo");

assert.equal(
  productionAdminPlan({ email: "a@crm.example", emailExists: false, userCount: 0 }),
  "create",
);
assert.equal(
  productionAdminPlan({ email: "a@crm.example", emailExists: true, userCount: 4 }),
  "keep",
);
assert.equal(
  productionAdminPlan({ email: "a@crm.example", emailExists: false, userCount: 2 }),
  "skip",
);
assert.equal(
  productionAdminPlan({ email: null, emailExists: false, userCount: 3 }),
  "skip",
);
assert.equal(
  productionAdminPlan({ email: null, emailExists: false, userCount: 0 }),
  "fail",
);
assert.equal(
  productionAdminPlan({
    email: "manager@local.test",
    emailExists: false,
    userCount: 0,
  }),
  "fail",
);
assert.equal(
  productionAdminPlan({
    email: "manager@local.test",
    emailExists: true,
    userCount: 1,
  }),
  "keep",
);
assert.equal(
  productionAdminFailError("manager@local.test"),
  PRODUCTION_DEMO_EMAIL_ERROR,
);
assert.equal(productionAdminFailError(null), PRODUCTION_EMAIL_REQUIRED_ERROR);
assert.equal(productionAdminFailError("  "), PRODUCTION_EMAIL_REQUIRED_ERROR);

assert.equal(specialtyBootstrapAction(false, "production-bootstrap"), "create");
assert.equal(specialtyBootstrapAction(true, "production-bootstrap"), "keep");
assert.equal(specialtyBootstrapAction(true, "local-demo"), "upsert");
assert.equal(specialtyBootstrapAction(false, "local-demo"), "upsert");

assert.doesNotThrow(() =>
  assertProdRuntimeSecrets({
    NODE_ENV: "development",
  }),
);
assert.throws(
  () =>
    assertProdRuntimeSecrets({
      NODE_ENV: "production",
      AUTH_SECRET: "",
    }),
  /AUTH_SECRET/,
);
assert.doesNotThrow(() =>
  assertProdRuntimeSecrets({
    NODE_ENV: "production",
    BOOTSTRAP_MODE: "prod",
    AUTH_SECRET: "y".repeat(AUTH_SECRET_MIN_LENGTH),
  }),
);
assert.doesNotThrow(() =>
  assertProdRuntimeSecrets({
    NODE_ENV: "development",
    BOOTSTRAP_MODE: "prod",
    AUTH_SECRET: "z".repeat(AUTH_SECRET_MIN_LENGTH),
    BOOTSTRAP_MANAGER_PASSWORD: "manager123",
  }),
);
