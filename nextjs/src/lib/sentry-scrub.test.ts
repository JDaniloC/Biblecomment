import { describe, it, expect } from "vitest";
import type { Event } from "@sentry/nextjs";
import { scrubEvent, scrubSpan, stripQuery } from "./sentry-scrub";

const SITE = "https://biblecomment.com.br";
const PRIVATE = /secret-\d/;

/** An event with only the fields a case cares about. */
function eventOf(fields: object): Event {
	return fields as Event;
}

describe("stripQuery", () => {
	it("drops the query string and fragment, keeping the path", () => {
		expect(stripQuery("https://x.test/reset-password?token=abc")).toBe(
			"https://x.test/reset-password",
		);
		expect(stripQuery("/search?q=amor#r")).toBe("/search");
		expect(stripQuery("/verses/gn/1")).toBe("/verses/gn/1");
	});
});

describe("scrubEvent", () => {
	it("removes tokens from the request, breadcrumbs and performance spans", () => {
		const event = eventOf({
			request: {
				url: `${SITE}/verify-email?token=secret-1`,
				query_string: "token=secret-1",
			},
			breadcrumbs: [
				{
					category: "navigation",
					data: { from: "/login", to: "/reset-password?token=secret-2" },
				},
				{
					category: "fetch",
					data: { url: "/api/x?token=secret-3", method: "GET" },
				},
			],
			spans: [
				{
					data: {
						"url.full": `${SITE}/reset-password?token=secret-4`,
						"url.query": "?token=secret-4",
					},
				},
			],
			contexts: {
				trace: { data: { "http.url": `${SITE}/verify-email?token=secret-5` } },
			},
		});

		const scrubbed = scrubEvent(event);

		expect(JSON.stringify(scrubbed)).not.toMatch(PRIVATE);
		expect(scrubbed.request?.url).toBe(`${SITE}/verify-email`);
		expect(scrubbed.breadcrumbs?.[0].data?.to).toBe("/reset-password");
		expect(scrubbed.breadcrumbs?.[1].data?.method).toBe("GET");
	});

	it("strips the addresses in request headers", () => {
		const routerState = encodeURIComponent(
			JSON.stringify(["", { children: ['__PAGE__?{"q":"secret-3"}', {}] }]),
		);
		const event = eventOf({
			request: {
				headers: {
					Referer: `${SITE}/search?q=secret-1`,
					referer: "/search?q=secret-2",
					"Next-Router-State-Tree": routerState,
					"next-url": "/search?q=secret-4",
					"x-forwarded-uri": "/reset-password?token=secret-5",
					"x-return-to": encodeURIComponent(`${SITE}/search?q=secret-6`),
					"user-agent": "Mozilla/5.0 (X11; Linux x86_64)",
				},
			},
		});

		const { request } = scrubEvent(event);

		expect(JSON.stringify(request)).not.toMatch(PRIVATE);
		expect(request?.headers?.Referer).toBe(`${SITE}/search`);
		expect(request?.headers?.["x-return-to"]).toBe(
			encodeURIComponent(`${SITE}/search`),
		);
		expect(request?.headers?.["user-agent"]).toBe(
			"Mozilla/5.0 (X11; Linux x86_64)",
		);
	});

	it("leaves out cookies and authorization wherever they are", () => {
		const event = eventOf({
			request: {
				method: "POST",
				url: `${SITE}/api/notes`,
				headers: {
					Cookie: "theme=secret-1",
					cookie: "theme=secret-2",
					Authorization: "Bearer secret-3",
					"Proxy-Authorization": "Basic secret-4",
					"X-Cron-Secret": "secret-6",
					"content-type": "application/json",
				},
				cookies: { theme: "secret-5" },
			},
			contexts: {
				response: {
					status_code: 500,
					headers: { "Set-Cookie": ["a=secret-6"] },
					cookies: { a: "secret-7" },
				},
			},
			breadcrumbs: [
				{ category: "http", data: { authorization: "secret-8", url: "/a" } },
			],
			spans: [
				{
					data: {
						"http.request.header.cookie": "secret-9",
						"http.request.header.cookie.theme": "secret-1",
						"http.request.header.authorization": "secret-2",
						"http.request.header.proxy_authorization": "secret-3",
						"http.request.header.x_cron_secret": "secret-7",
						"http.response.header.set_cookie.session": "secret-4",
						"http.response.header.set_cookie": "secret-5",
						"http.response.status_code": 500,
					},
				},
			],
		});

		const scrubbed = scrubEvent(event);

		expect(JSON.stringify(scrubbed)).not.toMatch(PRIVATE);
		expect(scrubbed.request).toEqual({
			method: "POST",
			url: `${SITE}/api/notes`,
			headers: { "content-type": "application/json" },
		});
		expect(scrubbed.contexts?.response).toEqual({
			status_code: 500,
			headers: {},
		});
		expect(scrubbed.breadcrumbs?.[0].data).toEqual({ url: "/a" });
		expect(scrubbed.spans?.[0].data).toEqual({
			"http.response.status_code": 500,
		});
	});

	it("leaves out request and response bodies", () => {
		const event = eventOf({
			request: { method: "POST", data: '{"text":"secret-1"}' },
			contexts: {
				response: { status_code: 500, data: "secret-2", body_size: 20 },
				trace: { data: { "http.request.body.data": "secret-3" } },
			},
			breadcrumbs: [
				{
					category: "fetch",
					data: {
						body: "secret-4",
						request_body: "secret-5",
						response_body: "secret-6",
						request_body_size: 12,
					},
				},
			],
			extra: {
				failure: {
					config: { method: "post", data: "secret-7" },
					request: { data: "secret-8", body: "secret-9" },
					response: { status: 400, data: { text: "secret-1" } },
				},
			},
			spans: [
				{
					data: {
						"http.request.body.data": "secret-2",
						"http.response.body.data": "secret-3",
						"http.response.body.size": 20,
					},
				},
			],
		});

		const scrubbed = scrubEvent(event);

		expect(JSON.stringify(scrubbed)).not.toMatch(PRIVATE);
		expect(scrubbed.request).toEqual({ method: "POST" });
		expect(scrubbed.contexts?.response).toEqual({
			status_code: 500,
			body_size: 20,
		});
		expect(scrubbed.breadcrumbs?.[0].data).toEqual({ request_body_size: 12 });
		expect(scrubbed.extra?.failure).toEqual({
			config: { method: "post" },
			request: {},
			response: { status: 400 },
		});
		expect(scrubbed.spans?.[0].data).toEqual({ "http.response.body.size": 20 });
	});

	it("writes a console line again from what is left of its objects", () => {
		const event = eventOf({
			breadcrumbs: [
				{
					category: "console",
					message: "failed: { authorization: 'secret-1' }",
					data: {
						arguments: [
							"failed:",
							{ authorization: "secret-2", href: "/a?q=secret-4" },
						],
					},
				},
				{
					category: "console",
					message: "[object Object]",
					data: {
						arguments: [
							{ stack: "Error: boom\n    at save", body: "secret-3" },
						],
					},
				},
				{
					category: "console",
					message: "2 notes saved",
					data: { arguments: ["%d notes saved", 2] },
				},
			],
		});

		const { breadcrumbs } = scrubEvent(event);

		expect(JSON.stringify(breadcrumbs)).not.toMatch(PRIVATE);
		expect(breadcrumbs?.map((crumb) => crumb.message)).toEqual([
			'failed: {"href":"/a"}',
			"Error: boom\n    at save",
			"2 notes saved",
		]);
	});

	it("leaves out the part of a body that a parse error quotes", () => {
		const event = eventOf({
			exception: {
				values: [
					{ value: `Unexpected token 's', "secret-1" is not valid JSON` },
					{ value: `Unexpected token '<', "<secret-2 "... is not valid JSON` },
					{ value: `Unexpected token '}', ..."secret-3"}" is not valid JSON` },
					{ value: 'JSON Parse error: Unexpected identifier "secret-4"' },
				],
			},
		});

		const values = scrubEvent(event).exception?.values;

		expect(JSON.stringify(values)).not.toMatch(PRIVATE);
		expect(values?.map(({ value }) => value)).toEqual([
			`Unexpected token 's', "[Filtered]" is not valid JSON`,
			`Unexpected token '<', "[Filtered]"... is not valid JSON`,
			`Unexpected token '}', ..."[Filtered]" is not valid JSON`,
			'JSON Parse error: Unexpected identifier "[Filtered]"',
		]);
	});

	it("strips the path of a failed server request", () => {
		const event = eventOf({
			contexts: {
				nextjs: {
					request_path: "/search?q=secret-1",
					router_path: "/search",
				},
			},
		});

		expect(scrubEvent(event).contexts?.nextjs).toEqual({
			request_path: "/search",
			router_path: "/search",
		});
	});

	it("strips the addresses written inside text", () => {
		const event = eventOf({
			message: "GET /search?q=secret-1 failed",
			transaction: "GET /search?q=secret-2",
			exception: {
				values: [
					{ type: "Error", value: `fetch ${SITE}/a?q=secret-3#top: 500` },
				],
			},
			breadcrumbs: [
				{
					category: "sentry.event",
					message: 'could not load "/api/x?q=secret-4"',
					data: { arguments: ["failed:", { href: "/a#secret-5" }] },
				},
			],
			extra: { note: `from=${SITE}/login?callbackUrl=secret-6` },
		});

		const scrubbed = scrubEvent(event);

		expect(JSON.stringify(scrubbed)).not.toMatch(PRIVATE);
		expect(scrubbed.message).toBe("GET /search failed");
		expect(scrubbed.transaction).toBe("GET /search");
		expect(scrubbed.exception?.values?.[0].value).toBe(`fetch ${SITE}/a 500`);
		expect(scrubbed.breadcrumbs?.[0].message).toBe('could not load "/api/x"');
		expect(scrubbed.extra?.note).toBe(`from=${SITE}/login`);
	});

	it("finds an address whatever the mark before it or inside its path", () => {
		const event = eventOf({
			extra: {
				values: [
					"NEXT_REDIRECT;replace;/reset-password?token=secret-1;307;",
					"</search?q=secret-2>; rel=prev",
					"/(app)/search?q=secret-3",
					"/a(b)/c.css?v=secret-4",
					`${SITE}/u/d'avila?q=secret-5`,
					"next|/search#secret-6",
				],
			},
		});

		expect(scrubEvent(event).extra?.values).toEqual([
			"NEXT_REDIRECT;replace;/reset-password",
			"</search>; rel=prev",
			"/(app)/search",
			"/a(b)/c.css",
			`${SITE}/u/d'avila`,
			"next|/search",
		]);
	});

	it("keeps text that is not an address as it was written", () => {
		const values = [
			"Ready? Go",
			"Invalid regular expression: /(?=a)/",
			"main > div#verses > button.save",
			"either/or? #1",
		];
		const event = eventOf({ extra: { values } });

		expect(scrubEvent(event).extra?.values).toEqual(values);
	});

	it("strips span names, span attributes and stack frame addresses", () => {
		const event = eventOf({
			spans: [
				{
					description: `${SITE}/search?q=secret-1`,
					data: {
						"http.request.header.referer": `${SITE}/search?q=secret-2`,
						"http.request.header.next_router_state_tree":
							"%5B%22__PAGE__%3Fsecret-3%22%5D",
						"http.request.header.cookie.authjs.callback_url": `${SITE}/a?q=secret-4`,
						"next.span_name": "GET /search?q=secret-5",
						"http.fragment": "#secret-6",
						"url.fragment": "#secret-7",
						"code.filepath": `${SITE}/search?q=secret-8`,
						"lcp.url": "image.png?q=secret-9",
						"browser.web_vital.lcp.url": "image.png?q=secret-1",
						"ui.element.url": "image.png?q=secret-2",
					},
				},
				{ description: "/_next/image?url=%2Fa.png&w=64", data: {} },
			],
			exception: {
				values: [
					{
						stacktrace: {
							frames: [
								{
									filename: `${SITE}/search?q=secret-3`,
									abs_path: `${SITE}/search?q=secret-4`,
								},
							],
						},
					},
				],
			},
			debug_meta: {
				images: [{ code_file: `${SITE}/search?q=secret-5` }],
			},
		});

		const scrubbed = scrubEvent(event);

		expect(JSON.stringify(scrubbed)).not.toMatch(PRIVATE);
		expect(scrubbed.spans?.[1].description).toBe("/_next/image");
		expect(scrubbed.exception?.values?.[0].stacktrace?.frames?.[0]).toEqual({
			filename: `${SITE}/search`,
			abs_path: `${SITE}/search`,
		});
	});

	it("strips the transaction name sent beside the event", () => {
		const event = eventOf({
			sdkProcessingMetadata: {
				dynamicSamplingContext: { transaction: "GET /search?q=secret-1" },
			},
		});

		expect(
			scrubEvent(event).sdkProcessingMetadata?.dynamicSamplingContext
				?.transaction,
		).toBe("GET /search");
	});

	it("leaves events without URLs alone", () => {
		const event = eventOf({ message: "boom" });
		expect(scrubEvent(event)).toEqual({ message: "boom" });
	});
});

describe("scrubSpan", () => {
	it("strips a span that is sent on its own", () => {
		const span = scrubSpan({
			span_id: "1",
			trace_id: "t",
			start_timestamp: 0,
			description: "/search?q=secret-1",
			data: {
				transaction: "/search?q=secret-2",
				"url.full": `${SITE}/search?q=secret-3`,
			},
		});

		expect(JSON.stringify(span)).not.toMatch(PRIVATE);
		expect(span.description).toBe("/search");
		expect(span.data).toEqual({
			transaction: "/search",
			"url.full": `${SITE}/search`,
		});
	});

	it("leaves cookies, authorization and bodies out of such a span", () => {
		const span = scrubSpan({
			data: {
				"http.request.header.cookie.theme": "secret-1",
				"http.request.header.authorization": "secret-2",
				"http.request.body.data": "secret-3",
				"http.request.method": "POST",
			},
		});

		expect(span.data).toEqual({ "http.request.method": "POST" });
	});
});
