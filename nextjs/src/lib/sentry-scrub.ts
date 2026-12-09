import type { Event } from "@sentry/nextjs";

/**
 * Error reports and performance traces carry addresses without their query
 * string or fragment, wherever the address is: request, headers, cookies,
 * breadcrumbs, contexts, spans, stack frames or running text.
 *
 * Password-reset and e-mail-verification links hold one-time tokens in the
 * query string, and search pages hold what the user typed. The path alone is
 * enough to debug.
 */
export function stripQuery(url: string): string {
	const cut = url.search(/[?#]/);
	return cut === -1 ? url : url.slice(0, cut);
}

// Field names below are compared in the form `fieldName` returns.

/** Fields that hold only a query, a fragment or the router state of a page. */
const DROPPED_FIELDS = new Set([
	"query-string",
	"url.query",
	"url.fragment",
	"http.query",
	"http.fragment",
	"next-router-state-tree",
	"x-invoke-query",
	"x-now-route-matches",
]);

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

function stripText(text: string): string {
	return text.replace(WORD, stripWord).replace(ENCODED_PATH, stripEncodedQuery);
}

/** `Referer`, `referer` and the span attribute for that header are one field. */
function fieldName(key: string): string {
	return key
		.toLowerCase()
		.replace(/^http\.request\.header\./, "")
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
	return scrubFields(value);
}

/** A scrubbed copy: objects the app still holds stay as they are. */
function scrubFields(source: object): Record<string, unknown> {
	const clean: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(source)) {
		const field = fieldName(key);
		if (DROPPED_FIELDS.has(field)) continue;
		clean[key] = SOURCE_FIELDS.has(field) ? value : scrubValue(value, field);
	}
	return clean;
}

export function scrubEvent<T extends Event>(event: T): T {
	// The SDK's own metadata holds live objects; of it, only the trace name is
	// sent, in the header beside the event.
	const { sdkProcessingMetadata, ...sent } = event;
	const trace = sdkProcessingMetadata?.dynamicSamplingContext;
	if (trace?.transaction) trace.transaction = stripText(trace.transaction);
	return Object.assign(event, scrubFields(sent));
}

/** For spans the SDK sends on their own, outside any event. */
export function scrubSpan<SpanData extends object>(span: SpanData): SpanData {
	return Object.assign(span, scrubFields(span));
}

/** The send hooks every Sentry setup (browser, server and edge) uses. */
export const scrubHooks = {
	beforeSend: scrubEvent,
	beforeSendTransaction: scrubEvent,
	beforeSendSpan: scrubSpan,
};
