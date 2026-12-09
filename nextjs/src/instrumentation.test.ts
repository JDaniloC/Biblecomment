import { afterAll, describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/nextjs";

type Setup = Parameters<typeof Sentry.init>[0];

const sdk = vi.hoisted(() => ({
	envelopes: [] as unknown[],
	setups: [] as object[],
}));

// The real server SDK, with every trace sampled and envelopes kept in memory.
// The browser setup is only recorded: this process runs the server build.
vi.mock("@sentry/nextjs", async (importOriginal) => {
	const actual = await importOriginal<typeof Sentry>();
	const transport = () => ({
		send: (envelope: unknown) => {
			sdk.envelopes.push(envelope);
			return Promise.resolve({});
		},
		flush: () => Promise.resolve(true),
	});
	return {
		...actual,
		captureRouterTransitionStart: vi.fn(),
		init: (options: Setup) => {
			sdk.setups.push(options ?? {});
			if (process.env.NEXT_RUNTIME !== "nodejs") return;
			actual.init({ ...options, tracesSampleRate: 1, transport });
		},
	};
});

const DSN = "https://key@o0.ingest.sentry.invalid/1";
const SITE = "https://biblecomment.com.br";

// Built at run time: stack frames quote this file's own source lines.
const hidden = (nth: number) => ["secret", nth].join("-");

/** What the setup hands to the SDK for one span sent on its own. */
function sendSpan(setup: object): string {
	const { beforeSendSpan } = setup as {
		beforeSendSpan?: (span: object) => object;
	};
	const span = { description: "/search?q=secret-1", data: {} };
	return JSON.stringify(beforeSendSpan ? beforeSendSpan(span) : span);
}

describe("error and performance reports", () => {
	afterAll(async () => {
		await Sentry.close();
		vi.unstubAllEnvs();
	});

	it("leave the server with addresses cut at the path", async () => {
		vi.stubEnv("SENTRY_DSN", DSN);
		vi.stubEnv("NEXT_RUNTIME", "nodejs");
		const { register } = await import("./instrumentation");
		register();

		Sentry.captureRequestError(
			new Error("render failed"),
			{
				path: `/search?q=${hidden(1)}`,
				method: "GET",
				headers: {
					referer: `${SITE}/search?q=${hidden(2)}`,
					cookie: `authjs.callback-url=${encodeURIComponent(`/a?q=${hidden(3)}`)}`,
					"next-router-state-tree": `%5B%22__PAGE__%3F${hidden(4)}%22%5D`,
				},
			},
			{ routerKind: "App Router", routePath: "/search", routeType: "render" },
		);
		Sentry.startSpan(
			{
				name: `GET /search?q=${hidden(5)}`,
				op: "http.server",
				forceTransaction: true,
				attributes: { "http.target": `/search?q=${hidden(6)}` },
			},
			() => "done",
		);
		await Sentry.flush(5000);

		const report = JSON.stringify(sdk.envelopes);
		expect(report).toContain("render failed");
		expect(report).toContain('"transaction":"GET /search"');
		expect(report).not.toMatch(/secret-\d/);
	});

	it("use the same rule for spans in the edge setup", async () => {
		vi.stubEnv("SENTRY_DSN", DSN);
		vi.stubEnv("NEXT_RUNTIME", "edge");
		const { register } = await import("./instrumentation");
		register();

		expect(sendSpan(sdk.setups.at(-1) ?? {})).not.toContain("secret");
	});

	it("use the same rule for spans in the browser setup", async () => {
		vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
		vi.stubEnv("NEXT_RUNTIME", "");
		const before = sdk.setups.length;
		await import("./instrumentation-client");

		expect(sdk.setups).toHaveLength(before + 1);
		expect(sendSpan(sdk.setups.at(-1) ?? {})).not.toContain("secret");
	});
});
