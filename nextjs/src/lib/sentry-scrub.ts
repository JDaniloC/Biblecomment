import type { Breadcrumb, Event } from "@sentry/nextjs";

/**
 * Error reports and performance traces carry addresses without their query
 * string or fragment, wherever the address is: request, headers, breadcrumbs,
 * contexts, spans, stack frames or running text. They carry no cookies, no
 * authorization header and no request or response body.
 *
 * Password-reset and e-mail-verification links hold one-time tokens in the
 * query string, and search pages hold what the user typed. The method, path,
 * status, other headers and stack traces are enough to debug.
 */
export function stripQuery(url: string): string {
	const cut = url.search(/[?#]/);
	return cut === -1 ? url : url.slice(0, cut);
}

// Field names below are compared in the form `fieldName` returns.

/**
 * Fields left out: queries, fragments, the router state of a page, cookies,
 * authorization and bodies.
 */
const DROPPED_FIELDS = new Set([
	"query-string",
	"url.query",
	"url.fragment",
	"http.query",
	"http.fragment",
	"next-router-state-tree",
	"x-invoke-query",
	"x-now-route-matches",
	"cookie",
	"cookies",
	"set-cookie",
	"authorization",
	"proxy-authorization",
	// The authorization of the scheduled tasks.
	"x-cron-secret",
	"body",
	"request-body",
	"response-body",
	"http.request.body",
	"http.request.body.data",
	"http.response.body",
	"http.response.body.data",
]);

/** Span attributes that name one cookie each. */
const ONE_COOKIE = /^(set-)?cookie\./;

/** Objects whose `data` is a body: the event's request, a logged HTTP call. */
const HTTP_CALLS = new Set(["request", "response", "config"]);

/** Fields whose whole value is one address, even a relative one. */
const ADDRESS_FIELDS = new Set([
	"url",
	"from",
	"to",
	"url.full",
	"http.url",
	"http.target",
	"referer",
	"next-url",
	"request-path",
	"filename",
	"abs-path",
	"code-file",
	"code.filepath",
	"lcp.url",
	"browser.web-vital.lcp.url",
	"ui.element.url",
]);

/** Lines of source code around a stack frame, kept as written. */
const SOURCE_FIELDS = new Set(["context-line", "pre-context", "post-context"]);

// A word of running text: no white space, double quote, backtick or angle
// bracket. Text is read word by word, so the time grows with its length only.
const WORD = /[^\s"`<>]+/g;

// Where an address starts in a word: its scheme, or the "/" of a path that
// opens the word or follows a separator.
const ADDRESS_START = /:\/\/|(?:^|['=(,:;[{|])\//;

// A "?" or "#" with something after it. Right after "(" it belongs to a regular
// expression.
const QUERY_MARK = /(?<!\()[?#]./;

// In a form body or a cookie "/" and "?" are percent-encoded. This takes a value
// from its first encoded "/" to its end.
const ENCODED_PATH = /%2F[^&;\s"'`<>]*/gi;

function stripEncodedQuery(path: string): string {
	const cut = path.search(/%3F|%23/i);
	return cut === -1 ? path : path.slice(0, cut);
}

/** The word cut before the query or fragment of the address in it. */
function stripWord(word: string): string {
	const start = word.search(ADDRESS_START);
	if (start === -1) return word;
	const mark = word.slice(start).search(QUERY_MARK);
	return mark === -1 ? word : word.slice(0, start + mark);
}

// A JSON parse error quotes the text it could not read, which can be a body.
const QUOTED_TEXT = /"[\s\S]{0,40}"(?=(?:\.\.\.)? is not valid JSON)/g;
const QUOTED_WORD = /(JSON Parse error: Unexpected identifier )"[^"]*"/g;

function stripText(text: string): string {
	return text
		.replace(QUOTED_TEXT, '"[Filtered]"')
		.replace(QUOTED_WORD, '$1"[Filtered]"')
		.replace(WORD, stripWord)
		.replace(ENCODED_PATH, stripEncodedQuery);
}

/** `Referer`, `referer` and the span attributes for that header are one field. */
function fieldName(key: string): string {
	return key
		.toLowerCase()
		.replace(/^http\.(request|response)\.header\./, "")
		.replace(/_/g, "-");
}

function scrubValue(value: unknown, field: string): unknown {
	if (typeof value === "string") {
		return ADDRESS_FIELDS.has(field) ? stripQuery(value) : stripText(value);
	}
	if (Array.isArray(value)) {
		return value.map((item) => scrubValue(item, field));
	}
	if (value === null || typeof value !== "object") return value;
	return scrubFields(value, field);
}

function isDropped(field: string, holder: string): boolean {
	if (field === "data") return HTTP_CALLS.has(holder);
	return DROPPED_FIELDS.has(field) || ONE_COOKIE.test(field);
}

/** A scrubbed copy: objects the app still holds stay as they are. */
function scrubFields(source: object, holder = ""): Record<string, unknown> {
	const clean: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(source)) {
		const field = fieldName(key);
		if (isDropped(field, holder)) continue;
		clean[key] = SOURCE_FIELDS.has(field) ? value : scrubValue(value, field);
	}
	return clean;
}

function isObject(value: unknown): value is object {
	return value !== null && typeof value === "object";
}

function printArgument(argument: unknown): string {
	if (!isObject(argument)) return String(argument);
	const { stack } = argument as { stack?: unknown };
	return typeof stack === "string" ? stack : JSON.stringify(argument);
}

/**
 * A console line printed from objects holds all they held, so it is written
 * again from the scrubbed arguments.
 */
function printConsoleLine(crumb: Breadcrumb): void {
	const args: unknown = crumb.data?.arguments;
	if (crumb.category !== "console" || !Array.isArray(args)) return;
	if (args.some(isObject)) crumb.message = args.map(printArgument).join(" ");
}

export function scrubEvent<T extends Event>(event: T): T {
	// The SDK's own metadata holds live objects; of it, only the trace name is
	// sent, in the header beside the event.
	const { sdkProcessingMetadata, ...sent } = event;
	const trace = sdkProcessingMetadata?.dynamicSamplingContext;
	if (trace?.transaction) trace.transaction = stripText(trace.transaction);
	Object.assign(event, scrubFields(sent));
	event.breadcrumbs?.forEach(printConsoleLine);
	return event;
}

/** For spans the SDK sends on their own, outside any event. */
export function scrubSpan<SpanData extends object>(span: SpanData): SpanData {
	return Object.assign(span, scrubFields(span));
}

// Header names the SDK holds back as personal.
const PERSONAL = ["forwarded", "-ip", "remote-", "via", "-user"];

/**
 * What the SDK collects on its own. Giving it at all turns on every field left
 * unnamed, so each one is written here: the SDK's defaults, without cookies,
 * bodies or the variables sent with a query.
 */
const dataCollection = {
	userInfo: false,
	cookies: false,
	httpHeaders: { request: { deny: PERSONAL }, response: { deny: PERSONAL } },
	httpBodies: [],
	urlQueryParams: { deny: PERSONAL },
	graphQL: { document: true, variables: false },
	genAI: { inputs: false, outputs: false },
	databaseQueryData: false,
	stackFrameVariables: true,
	frameContextLines: 7,
};

/** What every Sentry setup (browser, server and edge) takes. */
export const reportOptions = {
	dataCollection,
	beforeSend: scrubEvent,
	beforeSendTransaction: scrubEvent,
	beforeSendSpan: scrubSpan,
};
