import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    environmentOptions: { jsdom: { url: "http://localhost/admin/a" } },
    include: ["tests/**/*.test.{ts,tsx}"],
    restoreMocks: true
  }
});
