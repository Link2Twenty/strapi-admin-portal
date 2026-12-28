import { defineConfig, devices } from "@playwright/test";

// Not the default port of Strapi, so the tests can run next to `npm run develop`
const port = 1338;
const database = ".tmp/e2e.db";

export default defineConfig({
  testDir: "e2e",
  // Every worker runs a browser next to the same Strapi server
  workers: 2,
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [["github"], ["list"], ["html", { open: "never" }]]
    : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure"
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // With an empty database, which Strapi fills when it starts
    command: `node -e "fs.rmSync('${database}', { force: true })" && npm run start`,
    // Rather than a url, as checking that nothing uses it yet can hang on WSL: with mirrored
    // networking a port that was recently in use doesn't refuse connections
    wait: { stdout: /Strapi started successfully/ },
    timeout: 120_000,
    env: {
      PORT: String(port),
      DATABASE_FILENAME: database,
      STRAPI_TELEMETRY_DISABLED: "true"
    }
  }
});
