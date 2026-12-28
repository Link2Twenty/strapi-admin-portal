import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@strapi/strapi/admin": fileURLToPath(
        new URL("./tests/stubs/strapi-admin.ts", import.meta.url)
      )
    }
  },
  test: {
    environment: "jsdom",
    environmentOptions: { jsdom: { url: "http://localhost/admin/a" } },
    include: ["tests/**/*.test.{ts,tsx}"],
    restoreMocks: true
  }
});
