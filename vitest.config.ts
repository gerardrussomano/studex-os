import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const testDb =
  process.env.TEST_DATABASE_URL ?? "postgres://studex:studex@localhost:5432/studex_test";

export default defineConfig({
  resolve: {
    alias: {
      "server-only": fileURLToPath(new URL("./tests/helpers/empty.ts", import.meta.url)),
      "@": fileURLToPath(new URL("./", import.meta.url)),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/db/**/*.test.ts"],
    environment: "node",
    // Services import lib/db directly: point it at the test database, never at .env's.
    env: {
      DATABASE_URL: testDb,
      AUTH_SECRET: "vitest-only-secret-vitest-only-secret",
      ALLOWED_EMAILS: "ana@studex.test,marc@studex.test",
      APP_URL: "http://localhost:3000",
      FILES_DIR: ".data/test-files",
    },
    // DB tests share one test database: run files one at a time
    fileParallelism: false,
  },
});
