import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Understand the "@/..." imports, the same way Next.js does.
    tsconfigPaths: true,
    alias: {
      // "server-only" refuses to load outside the Next.js server. Tests are allowed to load server code.
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
  },
});