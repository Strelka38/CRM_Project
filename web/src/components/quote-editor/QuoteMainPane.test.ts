import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const pane = readFileSync(join(dir, "QuoteMainPane.tsx"), "utf8");
const modal = readFileSync(join(dir, "QuoteDirectoryCreateModals.tsx"), "utf8");
const clientSearch = readFileSync(join(dir, "../ClientQuickSearch.tsx"), "utf8");
const venueSearch = readFileSync(join(dir, "../VenueQuickSearch.tsx"), "utf8");
const calendar = readFileSync(join(dir, "../CalendarEntryFormModal.tsx"), "utf8");

assert.match(pane, /Заказчик[\s\S]*Добавить/);
assert.match(pane, /Площадка[\s\S]*Добавить/);
assert.equal(pane.includes('href="/venues"'), false);
assert.match(pane, /QuoteClientCreateModal/);
assert.match(pane, /QuoteVenueCreateModal/);
assert.match(pane, /clientId: client\.id/);
assert.match(pane, /contactId: client\.contactId/);
assert.match(pane, /venueId: venue\.id/);
assert.match(pane, /initialName=\{meta\.client\}/);
assert.match(pane, /initialName=\{meta\.place\}/);
assert.match(pane, /isManager && canCreateClient/);
assert.match(pane, /isManager && canCreateVenue/);
assert.match(pane, /clientCreateOpen && canCreateClient/);
assert.match(pane, /venueCreateOpen && canCreateVenue/);

assert.match(modal, /\/api\/clients/);
assert.match(modal, /\/api\/venues/);
assert.match(modal, /Укажите название компании/);
assert.match(modal, /Укажите название площадки/);
assert.match(modal, /уже есть/);
assert.match(modal, /Создание…/);
assert.match(modal, /Отмена/);
assert.match(modal, /if \(busy\) return/);
assert.match(modal, /data-autofocus/);
assert.match(modal, /max-w-md/);
assert.equal(modal.includes("router.push"), false);

assert.match(clientSearch, /export function ClientQuickSearch/);
assert.equal(clientSearch.includes("QuoteClientCreateModal"), false);
assert.match(venueSearch, /href="\/venues"/);
assert.match(calendar, /ClientQuickSearch/);
assert.equal(calendar.includes("QuoteClientCreateModal"), false);

console.log("QuoteMainPane.test.ts ok");
