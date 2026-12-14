import assert from "node:assert/strict";
import {
  canDownloadQrEquipmentDocument,
  clientSessionCookieOptions,
  clientSessionCookieSecure,
  presentQrEquipmentDocuments,
} from "./public-access-policy";

const httpsProxy = { protocol: "http:", forwardedProto: "https" };
const httpsDirect = { protocol: "https:", forwardedProto: null };
const localDev = { protocol: "http:", forwardedProto: null };
const localExplicit = { protocol: "https:", forwardedProto: "http" };

assert.equal(clientSessionCookieSecure(httpsProxy), true);
assert.equal(clientSessionCookieSecure({ protocol: "http:", forwardedProto: "HTTPS, http" }), true);
assert.equal(clientSessionCookieSecure(httpsDirect), true);
assert.equal(clientSessionCookieSecure(localDev), false);
assert.equal(clientSessionCookieSecure({ protocol: "http:", forwardedProto: "" }), false);
assert.equal(clientSessionCookieSecure(localExplicit), false);
assert.equal(clientSessionCookieSecure({ protocol: "http:", forwardedProto: "http" }), false);

const prodCookie = clientSessionCookieOptions(httpsProxy);
assert.equal(prodCookie.secure, true);
assert.equal(prodCookie.httpOnly, true);
assert.equal(prodCookie.sameSite, "lax");
assert.equal(prodCookie.path, "/");
assert.equal(prodCookie.maxAge, 60 * 60 * 24 * 30);

const devCookie = clientSessionCookieOptions(localDev);
assert.equal(devCookie.secure, false);
assert.deepEqual(clientSessionCookieOptions(localDev, 0), {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  secure: false,
  maxAge: 0,
});
assert.equal(clientSessionCookieOptions(httpsProxy, 0).secure, true);

const active = { userId: "user-1", active: true };
const anonymous = { userId: null, active: false };
const stale = { userId: "user-1", active: false };

assert.equal(canDownloadQrEquipmentDocument(active), true);
assert.equal(canDownloadQrEquipmentDocument(anonymous), false);
assert.equal(canDownloadQrEquipmentDocument(stale), false);
assert.equal(canDownloadQrEquipmentDocument({ userId: "", active: true }), false);

const docs = [{ id: "doc-1", filename: "passport.pdf" }];
assert.deepEqual(presentQrEquipmentDocuments(docs, active), {
  documents: docs,
  locked: false,
});
assert.deepEqual(presentQrEquipmentDocuments(docs, anonymous), {
  documents: [],
  locked: true,
});
assert.deepEqual(presentQrEquipmentDocuments(docs, stale), {
  documents: [],
  locked: true,
});
assert.deepEqual(presentQrEquipmentDocuments([], active), {
  documents: [],
  locked: false,
});
