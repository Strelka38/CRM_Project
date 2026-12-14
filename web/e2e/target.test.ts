import assert from "node:assert/strict";
import { allowSmokeRequest, assertLocalSmokeBase, readSmokeTarget } from "./target";

const base = "http://127.0.0.1:3100";

assert.equal(assertLocalSmokeBase(base), base);
assert.equal(assertLocalSmokeBase("http://localhost:3100/"), "http://localhost:3100");
assert.equal(assertLocalSmokeBase("http://[::1]:3100"), "http://[::1]:3100");
assert.equal(assertLocalSmokeBase("https://127.0.0.1:3443"), "https://127.0.0.1:3443");

assert.throws(() => assertLocalSmokeBase("http://127.0.0.1:3000"), /3000/);
assert.throws(() => assertLocalSmokeBase("http://localhost:3000/calendar"), /3000/);
assert.throws(() => assertLocalSmokeBase("https://crm.example"), /loopback/);
assert.throws(() => assertLocalSmokeBase("http://192.168.0.10:3100"), /loopback/);
assert.throws(() => assertLocalSmokeBase("http://user:secret@127.0.0.1:3100"), /логин или пароль/);
assert.throws(() => assertLocalSmokeBase("http://127.0.0.1:3100/crm"), /корнем/);
assert.throws(() => assertLocalSmokeBase("not-a-url"), /абсолютным/);

assert.equal(allowSmokeRequest(base, "http://127.0.0.1:3100/calendar", "GET"), true);
assert.equal(allowSmokeRequest(base, "http://localhost:3100/api/calculations", "GET"), true);
assert.equal(
  allowSmokeRequest(base, "http://127.0.0.1:3100/api/auth/callback/credentials", "POST"),
  true,
);
assert.equal(
  allowSmokeRequest(base, "http://127.0.0.1:3100/api/auth/signin/credentials", "POST"),
  true,
);
assert.equal(allowSmokeRequest(base, "http://127.0.0.1:3100/api/me/presence", "POST"), false);
assert.equal(allowSmokeRequest(base, "http://127.0.0.1:3100/api/quotes", "POST"), false);
assert.equal(allowSmokeRequest(base, "http://127.0.0.1:3100/api/auth/signout", "POST"), false);
assert.equal(allowSmokeRequest(base, "http://127.0.0.1:3000/calendar", "GET"), false);
assert.equal(allowSmokeRequest(base, "https://crm.example/calendar", "GET"), false);
assert.equal(allowSmokeRequest(base, "http://127.0.0.1:3100/api/quotes/1", "PATCH"), false);
assert.equal(allowSmokeRequest(base, "http://127.0.0.1:3100/api/quotes/1", "DELETE"), false);

const previous = {
  baseURL: process.env.SMOKE_BASE_URL,
  email: process.env.SMOKE_EMAIL,
  password: process.env.SMOKE_PASSWORD,
};
try {
  process.env.SMOKE_BASE_URL = base;
  process.env.SMOKE_EMAIL = "smoke@localhost";
  process.env.SMOKE_PASSWORD = "not-a-secret";
  const target = readSmokeTarget();
  assert.equal(target.baseURL, base);
  assert.equal(target.email, "smoke@localhost");
  assert.equal(target.password, "not-a-secret");

  process.env.SMOKE_BASE_URL = "https://prod.example";
  assert.throws(() => readSmokeTarget(), /loopback/);
  process.env.SMOKE_BASE_URL = "http://127.0.0.1:3000";
  assert.throws(() => readSmokeTarget(), /3000/);
} finally {
  if (previous.baseURL === undefined) delete process.env.SMOKE_BASE_URL;
  else process.env.SMOKE_BASE_URL = previous.baseURL;
  if (previous.email === undefined) delete process.env.SMOKE_EMAIL;
  else process.env.SMOKE_EMAIL = previous.email;
  if (previous.password === undefined) delete process.env.SMOKE_PASSWORD;
  else process.env.SMOKE_PASSWORD = previous.password;
}
