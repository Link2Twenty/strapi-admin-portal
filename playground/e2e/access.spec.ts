import { articles, expect, fillLogin, login, test } from "./fixtures";

import type { Page } from "@playwright/test";

const badge = (page: Page) => page.getByTestId("admin-badge");

test("mounts on the login page, without a logged in user", async ({ page }) => {
  await page.goto("/admin/auth/login");
  await expect(
    page.getByText("By logging in you agree to the terms")
  ).toBeVisible();
  await expect(badge(page)).toHaveCount(0);
});

test("keeps a sidebar injection on every page, for allowed users only", async ({
  page
}) => {
  await login(page, "admin");
  await expect(badge(page)).toBeVisible();
  await page.goto(articles);
  await expect(badge(page)).toBeVisible();
  await expect(badge(page)).toHaveCount(1);

  // Without reloading the page, which would hide it if the permissions were kept
  await page.evaluate(() => Object.assign(window, { isSamePage: true }));
  await page.getByRole("button", { name: /Ada/ }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/auth\/login/);
  await expect(badge(page)).toHaveCount(0);

  await fillLogin(page, "author");
  await page.getByRole("link", { name: "Content Manager" }).click();
  await expect(page).toHaveURL(/\/content-manager/);
  expect(await page.evaluate(() => "isSamePage" in window)).toBe(true);
  await expect(badge(page)).toHaveCount(0);
});
