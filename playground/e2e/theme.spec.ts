import { expect, login, test } from "./fixtures";

import type { Locator } from "@playwright/test";

const background = (locator: Locator) =>
  locator.evaluate((element) => getComputedStyle(element).backgroundColor);

test("follows the theme, and leaves the styles of the admin alone", async ({
  page
}) => {
  await login(page, "admin");
  await page.goto("/admin/me");
  const button = page.getByRole("button", { name: "Back to home" });
  const body = page.locator("body");
  await expect(button).toBeVisible();
  const light = {
    button: await background(button),
    body: await background(body)
  };

  await page.getByRole("combobox", { name: /interface mode/i }).click();
  await page.getByRole("option", { name: /dark/i }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect.poll(() => background(body)).not.toBe(light.body);
  await expect.poll(() => background(button)).not.toBe(light.button);
  const dark = await background(body);

  // Leaving removes the component, which used to take the global styles along with it
  await button.click();
  await expect(page).toHaveURL(/\/admin\/?$/);
  await expect(button).toHaveCount(0);
  expect(await background(body)).toBe(dark);
  await expect(page.locator("html")).toHaveCSS("font-size", "10px");
  await expect(body).toHaveCSS("margin", "0px");
});
