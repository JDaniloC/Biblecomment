import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		tsconfigPaths: true,
	},
	// tsconfig keeps `jsx: preserve` for Next; tests need the JSX compiled.
	oxc: {
		jsx: { runtime: "automatic" },
	},
	test: {
		environment: "node",
		globals: false,
		include: [
			"src/**/*.test.ts",
			"src/**/*.test.tsx",
			// cypress/tasks/* runs in node (Cypress' Node-side); guard tests
			// live there so safety helpers stay close to their consumers.
			"cypress/tasks/**/*.test.ts",
		],
	},
});
