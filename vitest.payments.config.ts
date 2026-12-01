import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Scoped runner: do not pull Playwright or Node database tests into Vitest.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { environment: "node", include: ["tests/payments/**/*.spec.ts"] },
});
