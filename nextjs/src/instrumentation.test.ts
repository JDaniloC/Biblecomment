import {
	createServer,
	type IncomingMessage,
	type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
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

/** Reads the body the way Next does, then reports an error and a trace. */
async function answer(req: IncomingMessage, res: ServerResponse) {
	const chunks: unknown[] = [];
	await new Promise((resolve) => {
		req.on("data", (chunk) => chunks.push(chunk));
		req.on("end", resolve);
	});
	Sentry.startSpan(
		{ name: "POST /api/notes", op: "http.server", forceTransaction: true },
		() => Sentry.captureException(new Error("handler failed")),
	);
	res.end("done");
}

/** One real request, so the SDK's own collection runs. */
async function serveOnce(headers: Record<string, string>, body: string) {
	const server = createServer(answer);
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as AddressInfo;
	const url = `http://127.0.0.1:${port}/api/notes`;
	const res = await fetch(url, { method: "POST", headers, body });
	await res.text();
	await new Promise((resolve) => server.close(resolve));
}

/** The collection every setup asks of the SDK. */
const NOTHING_PRIVATE = {
	dataCollection: { userInfo: false, cookies: false, httpBodies: [] },
};

describe("error and performance reports", () => {
	beforeAll(async () => {
		vi.stubEnv("SENTRY_DSN", DSN);
		vi.stubEnv("NEXT_RUNTIME", "nodejs");
		const { register } = await import("./instrumentation");
		register();
	});

	afterAll(async () => {
		await Sentry.close();
		vi.unstubAllEnvs();
	});

	it("leave the server with addresses cut at the path", async () => {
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

	it("leave the server without cookies, authorization or bodies", async () => {
		const address = ["203", "0", "113", "7"].join(".");
		const headers = {
			cookie: `authjs.session-token=${hidden(1)}; theme=${hidden(2)}`,
			authorization: `Bearer ${hidden(3)}`,
			"proxy-authorization": `Basic ${hidden(4)}`,
			"content-type": "application/json",
			"x-forwarded-for": address,
		};
		sdk.envelopes.length = 0;

		await serveOnce(headers, JSON.stringify({ text: hidden(5) }));
		Sentry.captureRequestError(
			new Error("render failed"),
			{ path: "/search", method: "GET", headers },
			{ routerKind: "App Router", routePath: "/search", routeType: "render" },
		);
		await Sentry.flush(5000);

		const report = JSON.stringify(sdk.envelopes);
		expect(report).toContain("handler failed");
		expect(report).toContain("render failed");
		expect(report).toContain('"transaction":"POST /api/notes"');
		expect(report).toContain('"method":"POST"');
		expect(report).toContain('"content-type":"application/json"');
		expect(report).not.toMatch(/secret-\d/);
		expect(report).not.toContain(address);
	});

	it("use the same rule for spans in the edge setup", async () => {
		vi.stubEnv("SENTRY_DSN", DSN);
		vi.stubEnv("NEXT_RUNTIME", "edge");
		const { register } = await import("./instrumentation");
		register();

		expect(sdk.setups.at(-1)).toMatchObject(NOTHING_PRIVATE);
		expect(sendSpan(sdk.setups.at(-1) ?? {})).not.toContain("secret");
	});

	it("use the same rule for spans in the browser setup", async () => {
		vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
		vi.stubEnv("NEXT_RUNTIME", "");
		const before = sdk.setups.length;
		await import("./instrumentation-client");

		expect(sdk.setups).toHaveLength(before + 1);
		expect(sdk.setups.at(-1)).toMatchObject(NOTHING_PRIVATE);
		expect(sendSpan(sdk.setups.at(-1) ?? {})).not.toContain("secret");
	});
});
