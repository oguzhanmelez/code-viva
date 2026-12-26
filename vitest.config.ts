import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      {
        // Needs Docker. Image builds dominate, hence the long timeouts.
        test: {
          name: "integration",
          // Side by side, the files slow each other down until time limits no longer hold.
          fileParallelism: false,
          include: ["tests/integration/**/*.test.ts"],
          testTimeout: 120_000,
          hookTimeout: 300_000,
        },
      },
    ],
  },
});
