import { expect, test, type Page } from "@playwright/test";
import { fencePage, readSmokeTarget } from "./target";

const target = readSmokeTarget();

test.beforeEach(async ({ page }, info) => {
  await fencePage(page, target.baseURL);
  const layout = info.project.name === "mobile" ? "mobile" : "desktop";
  await page.addInitScript((mode: string) => {
    localStorage.setItem("bs-crm-layout", mode);
    document.cookie = `bs-crm-layout=${encodeURIComponent(mode)}; path=/; max-age=31536000; SameSite=Lax`;
  }, layout);
});

function expectOrigin(page: Page) {
  expect(new URL(page.url()).origin).toBe(target.baseURL);
}

async function login(page: Page) {
  await page.goto("/login");
  expectOrigin(page);
  await page.getByRole("textbox", { name: "Email" }).fill(target.email);
  await page.locator('input[type="password"]').fill(target.password);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL(/\/calendar(?:\?|$)/);
  expectOrigin(page);
  await expect(page.locator('[role="alert"]').filter({ hasText: /\S/ })).toHaveCount(0);
}

test("гость с календаря и калькуляций уходит на вход @guest", async ({ page }) => {
  await page.goto("/calendar");
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  expectOrigin(page);
  expect(new URL(page.url()).searchParams.get("callbackUrl")).toBe("/calendar");
  await expect(page.getByRole("heading", { name: "Вход" })).toBeVisible();

  await page.goto("/calculations");
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  expectOrigin(page);
  expect(new URL(page.url()).searchParams.get("callbackUrl")).toBe("/calculations");
});

test("вход синтетического пользователя @desktop", async ({ page }) => {
  await login(page);
  await expect(page.getByRole("heading", { name: "Вход" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Сегодня" })).toBeVisible();
});

test("календарь @desktop", async ({ page }) => {
  await login(page);
  await expect(page.locator(".cal-page")).toBeVisible();
  await expect(page.getByRole("group", { name: "Фильтры календаря" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Предыдущий месяц" })).toBeVisible();
  await expect(page.locator(".cal-page h1")).toContainText(/\d{4}/);
  await expect(page.locator("#app-sidebar").getByRole("link", { name: "Календарь" })).toBeVisible();
});

async function openCalculations(page: Page, mode: "desktop" | "mobile") {
  await login(page);
  await page.goto("/calculations");
  expectOrigin(page);
  await expect(page.getByRole("heading", { name: "Калькуляции" })).toBeVisible();
  await expect(page.getByLabel("Период")).toBeVisible();
  await expect(page.getByText("Загрузка…")).toBeHidden();
  await expect(page.getByText("Не удалось загрузить калькуляции")).toHaveCount(0);

  const table = page.locator("table.data-table");
  const empty = page.getByRole("status").filter({ hasText: "Нет проектов" });
  await expect(table.or(empty)).toHaveCount(1);

  if (mode === "desktop") {
    await expect(page.locator("#app-sidebar")).toBeVisible();
    await expect(page.locator(".app-bottombar")).toBeHidden();
    if ((await table.count()) > 0) await expect(table).toBeVisible();
    else await expect(empty).toBeVisible();
    return;
  }

  await expect(page.locator("#app-sidebar")).toBeHidden();
  await expect(page.locator(".app-bottombar")).toBeVisible();
  await expect(page.getByRole("button", { name: "Все разделы" })).toBeVisible();
  if ((await table.count()) > 0) {
    await expect(table).toBeHidden();
    await expect(page.getByText("Выбрать все", { exact: true })).toBeVisible();
  } else {
    await expect(empty).toBeVisible();
  }
}

test("калькуляции на широком экране @desktop", async ({ page }) => {
  await openCalculations(page, "desktop");
});

test("калькуляции на узком экране @mobile", async ({ page }) => {
  await openCalculations(page, "mobile");
});
