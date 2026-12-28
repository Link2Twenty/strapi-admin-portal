import { articles, entryTools, expect, login, test } from "./fixtures";

test.beforeEach(({ page }) => login(page, "admin"));

test("replaces the create button of Strapi in the list of entries", async ({
  page
}) => {
  await page.goto(articles);
  const link = page.getByRole("link", { name: "Write an article" });
  await expect(link).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Create new entry" })
  ).toBeHidden();

  await link.click();
  await expect(page).toHaveURL(/\/api::article\.article\/create/);
  await expect(entryTools(page).id).toHaveText("create");
});

test("follows the page when switching between entries", async ({ page }) => {
  await page.goto(articles);
  await page.getByText("First article").click();

  const tools = entryTools(page);
  await expect(tools.count).toHaveText("Count: 0");
  const firstId = await tools.id.innerText();
  expect(page.url()).toContain(firstId);
  await tools.count.click();
  await expect(tools.count).toHaveText("Count: 1");

  await tools.other.click();
  await expect(tools.id).not.toHaveText(firstId);
  expect(page.url()).toContain(await tools.id.innerText());
  // In the panel of the new page, without anything left behind from the old one
  await expect(page.locator("aside #entry-tools")).toBeVisible();
  await expect(tools.id).toHaveCount(1);

  await page.goBack();
  await expect(tools.id).toHaveText(firstId);
  await expect(tools.id).toHaveCount(1);
});

test("stays on the page while creating and saving an entry", async ({
  page
}) => {
  await page.goto(`${articles}/create`);
  const tools = entryTools(page);
  await expect(tools.id).toHaveText("create");

  const title = page.getByLabel("title");
  await title.fill("Created by a test");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(tools.id).not.toHaveText("create");
  expect(page.url()).toContain(await tools.id.innerText());

  await tools.count.click();
  await expect(tools.count).toHaveText("Count: 1");
  await title.fill("Saved by a test");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
  await expect(tools.count).toHaveText("Count: 1");
  await expect(tools.id).toHaveCount(1);
});

test("warns about unsaved changes when an injected button leaves", async ({
  page
}) => {
  await page.goto(articles);
  await page.getByText("Second article").click();
  await page.getByLabel("title").fill("Not saved");
  const { leave } = entryTools(page);

  await leave.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByLabel("title")).toHaveValue("Not saved");

  await leave.click();
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(page).toHaveURL(/\/admin\/me$/);
});
