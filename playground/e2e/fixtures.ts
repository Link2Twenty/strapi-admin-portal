import { expect, test as base } from "@playwright/test";
import { password, users } from "../src/users";

import type { Page } from "@playwright/test";

export const articles =
  "/admin/content-manager/collection-types/api::article.article";

/** Log in on the login page, which has to be open already */
export const fillLogin = async (page: Page, user: keyof typeof users) => {
  await page.locator('[name="email"]').fill(users[user].email);
  await page.locator('[name="password"]').fill(password);
  await page.getByRole("button", { name: "Login" }).click();
  await expect(
    page.getByRole("button", { name: users[user].firstname })
  ).toBeVisible();
};

export const login = async (page: Page, user: keyof typeof users) => {
  await page.goto("/admin/auth/login");
  await fillLogin(page, user);
};

/**
 * Text of the injected entry tools: the id they were given, and the state they keep. There should
 * only ever be one of them on the page.
 */
export const entryTools = (page: Page) => ({
  id: page.getByTestId("entry-id"),
  count: page.getByRole("button", { name: /^Count:/ }),
  other: page.getByRole("button", { name: "Other entry" }),
  leave: page.getByRole("button", { name: "Leave for profile" })
});

type Fixtures = { errors: string[]; skipGuidedTour: void };

export const test = base.extend<Fixtures>({
  // The tour covers the page. Strapi only shows it to the first super admin, and has no setting
  // to turn it off
  skipGuidedTour: [
    async ({ page }, use) => {
      await page.route("**/admin/guided-tour-meta", async (route) => {
        const response = await route.fetch();
        const json = await response.json();
        if (json.data) json.data.isFirstSuperAdminUser = false;
        await route.fulfill({ response, json });
      });
      await use();
    },
    { auto: true }
  ],
  // Fails a test when the page logs an error, as most problems with injections end up there
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error" && /injection/i.test(message.text())) {
          errors.push(message.text());
        }
      });
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true }
  ]
});

export { expect };
