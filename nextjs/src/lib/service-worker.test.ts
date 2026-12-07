import { readFileSync } from "node:fs";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

// The worker is a plain script in public/, so it runs here against a fake
// `self`, enough to see what it precaches and what it answers from cache.
const ORIGIN = "https://example.test";

type Listener = (event: unknown) => void;

function loadWorker(existing: string[] = []) {
	const listeners: Record<string, Listener> = {};
	const precached: string[] = [];
	const dropped: string[] = [];
	const cache = {
		add: (url: string) => {
			precached.push(url);
			return Promise.resolve();
		},
		put: () => Promise.resolve(),
		match: () => Promise.resolve(),
	};
	runInNewContext(
		readFileSync(path.join(process.cwd(), "public", "sw.js"), "utf8"),
		{
			URL,
			caches: {
				open: () => Promise.resolve(cache),
				match: () => Promise.resolve("cached"),
				keys: () => Promise.resolve(existing),
				delete: (key: string) => Promise.resolve(dropped.push(key)),
			},
			self: {
				clients: { claim: () => Promise.resolve() },
				location: { origin: ORIGIN },
				skipWaiting: () => Promise.resolve(),
				addEventListener: (type: string, listener: Listener) => {
					listeners[type] = listener;
				},
			},
		},
	);
	return { listeners, precached, dropped };
}

function answersFromCache(pathname: string) {
	let answered = false;
	loadWorker().listeners.fetch({
		request: { method: "GET", mode: "cors", url: `${ORIGIN}${pathname}` },
		respondWith: () => {
			answered = true;
		},
	});
	return answered;
}

describe("service worker", () => {
	// An old offline shell or chapter snapshot would ignore the reading settings.
	it("drops what was saved before the reading settings", async () => {
		const { listeners, dropped } = loadWorker([
			"biblecomment-v6",
			"biblecomment-runtime-v6",
		]);
		let activated: Promise<unknown> = Promise.resolve();
		listeners.activate({
			waitUntil: (work: Promise<unknown>) => {
				activated = work;
			},
		});
		await activated;

		expect(dropped).toEqual(["biblecomment-v6", "biblecomment-runtime-v6"]);
	});

	// Cached first, a returning visitor would keep an old manifest, and Chrome
	// decides from it whether to offer installing the site.
	it("leaves the manifest to the network", async () => {
		const { listeners, precached } = loadWorker();
		let installed: Promise<unknown> = Promise.resolve();
		listeners.install({
			waitUntil: (work: Promise<unknown>) => {
				installed = work;
			},
		});
		await installed;

		expect(precached).toContain("/icons/icon-192.png");
		expect(precached).not.toContain("/manifest.webmanifest");
		expect(answersFromCache("/manifest.webmanifest")).toBe(false);
		expect(answersFromCache("/icons/icon-192.png")).toBe(true);
	});
});
