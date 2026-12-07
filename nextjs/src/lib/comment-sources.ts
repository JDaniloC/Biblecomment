/**
 * Sources written inside a comment as "[Fonte: Autor, Obra, p. 3]": finding the
 * markers, counting the text without them and deciding how each one is shown.
 * Pure and without imports, so the editors, the server and the share card all
 * read a comment the same way.
 */

export const COMMENT_MIN_LENGTH = 200;
export const COMMENT_MAX_LENGTH = 1000;
/** Characters between "[Fonte:" and "]". */
export const MAX_SOURCE_LENGTH = 300;
/** Marker characters, in all, that the maximum does not count. */
export const MAX_EXEMPT_LENGTH = 600;
export const COMMENT_TOO_LONG_MESSAGE = `O comentário passou de ${COMMENT_MAX_LENGTH} caracteres (as fontes não contam).`;

/** A shorter quotation in the middle of a sentence is part of the sentence. */
const MIN_MID_SENTENCE_QUOTE = 80;
const OPEN = "[Fonte:";

const SPACE = /[ \t\u00a0\u200b]/u;
const BLANK = /[ \t\r\n\u00a0\u200b]/u;
const GAP_PUNCTUATION = /[ \t\u00a0\u200b.,;:!?…–—-]/u;
const TRAILING_PUNCTUATION = /^[.,;:!?…]*/u;
const ENDS_LINE = /^[ \t\r\u00a0\u200b]*(?:\n|$)/u;
const INTRODUCES_QUOTE = /[\n\r:.!?…]/u;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const STARTS_WITH_WORD = /^[\p{L}\p{N}]/u;
const PUNCTUATION_OR_SYMBOL = /[\p{P}\p{S}]/u;
const WORDS = /[\p{L}\p{M}\p{N}]+/gu;

export interface SourceMarker {
	start: number;
	bodyStart: number;
	bodyEnd: number;
	end: number;
}

/** "attached" sits under a quotation; the others are bands. */
export type SourcePlacement = "attached" | "line" | "inline";

interface SourceLeaf {
	type: "text" | "hidden";
	start: number;
	end: number;
}

interface QuoteBlock {
	type: "block";
	start: number;
	end: number;
	children: SourceNode[];
}

/** Children: opening syntax, body, closing syntax and, if any, punctuation. */
export interface SourceCitation {
	type: "source";
	placement: SourcePlacement;
	start: number;
	end: number;
	children: SourceNode[];
}

export type SourceNode = SourceLeaf | QuoteBlock | SourceCitation;

export function findSourceMarkers(text: string): SourceMarker[] {
	const markers: SourceMarker[] = [];
	let from = 0;
	for (;;) {
		const start = text.indexOf(OPEN, from);
		if (start === -1) return markers;
		from = start + 1;

		let depth = 0;
		let lineBreaks = 0;
		let close = -1;
		// The length limit also bounds the scan, so hostile input stays linear.
		const limit = Math.min(
			text.length,
			start + OPEN.length + MAX_SOURCE_LENGTH + 1,
		);
		for (let i = start + OPEN.length; i < limit; i += 1) {
			const ch = text[i];
			if (ch === "\n" && (lineBreaks += 1) > 1) break;
			if (ch === "[") depth += 1;
			else if (ch === "]") {
				if (depth === 0) {
					close = i;
					break;
				}
				depth -= 1;
			}
		}
		if (close === -1) continue;

		let bodyStart = start + OPEN.length;
		let bodyEnd = close;
		while (bodyStart < bodyEnd && BLANK.test(text[bodyStart])) bodyStart += 1;
		while (bodyEnd > bodyStart && BLANK.test(text[bodyEnd - 1])) bodyEnd -= 1;
		const body = text.slice(bodyStart, bodyEnd);
		if (!LETTER_OR_DIGIT.test(body) || body.includes(OPEN)) continue;

		markers.push({ start, bodyStart, bodyEnd, end: close + 1 });
		from = close + 1;
	}
}

export function hasSources(text: string): boolean {
	return findSourceMarkers(text).length > 0;
}

/** The length the maximum is measured on. */
export function countedLength(text: string): number {
	const exempt = findSourceMarkers(text).reduce(
		(n, m) => n + m.end - m.start,
		0,
	);
	return text.length - Math.min(exempt, MAX_EXEMPT_LENGTH);
}

/** What an editor shows and enforces: the minimum as typed, the maximum counted. */
export function commentLength(text: string): {
	shown: number;
	target: number;
	tooShort: boolean;
	tooLong: boolean;
} {
	const tooShort = text.length < COMMENT_MIN_LENGTH;
	const counted = countedLength(text);
	return {
		shown: tooShort ? text.length : counted,
		target: tooShort ? COMMENT_MIN_LENGTH : COMMENT_MAX_LENGTH,
		tooShort,
		tooLong: counted > COMMENT_MAX_LENGTH,
	};
}

/** Quotation pairs outside the markers, as closer index -> opener index. */
// skipcq: JS-R1005 - splitting this scanner is a refactor of its own
function pairQuotes(
	text: string,
	markers: SourceMarker[],
): Map<number, number> {
	const pairs = new Map<number, number>();
	const stacks: Record<string, number[]> = {
		'"': [],
		"'": [],
		"“": [],
		"‘": [],
	};
	const edge = (c: string | undefined) =>
		c === undefined || /\s|\u200b/u.test(c);
	const punct = (c: string | undefined) =>
		c !== undefined && PUNCTUATION_OR_SYMBOL.test(c);
	const close = (stack: number[], at: number) => {
		const opener = stack.pop();
		if (opener !== undefined) pairs.set(at, opener);
	};

	let next = 0;
	for (let i = 0; i < text.length; i += 1) {
		if (next < markers.length && i === markers[next].start) {
			i = markers[next].end - 1;
			next += 1;
			continue;
		}
		const ch = text[i];
		const before: string | undefined = text[i - 1];
		const after: string | undefined = text[i + 1];
		const apostrophe =
			(ch === "'" || ch === "’") &&
			before !== undefined &&
			after !== undefined &&
			LETTER_OR_DIGIT.test(before) &&
			LETTER_OR_DIGIT.test(after);
		if (apostrophe) continue;

		if (ch === "“" || ch === "‘") stacks[ch].push(i);
		else if (ch === "”") close(stacks["“"], i);
		else if (ch === "’") close(stacks["‘"], i);
		else if (ch === '"' || ch === "'") {
			// A straight quote opens or closes depending on what touches it.
			const stack = stacks[ch];
			const canOpen =
				!edge(after) && (!punct(after) || edge(before) || punct(before));
			const canClose =
				!edge(before) && (!punct(before) || edge(after) || punct(after));
			if (canOpen && !canClose) stack.push(i);
			else if (canClose && !canOpen) close(stack, i);
			else if (stack.length > 0) close(stack, i);
			else stack.push(i);
		}
	}
	return pairs;
}

/** Where a quotation would end before a marker, within one blank line. */
function lookBehind(text: string, markerStart: number) {
	let i = markerStart;
	let lineBreaks = 0;
	while (i > 0 && BLANK.test(text[i - 1])) {
		if (text[i - 1] === "\n") lineBreaks += 1;
		i -= 1;
	}
	if (lineBreaks > 2) return null;
	const quoteEnd = i;
	while (i > 0 && GAP_PUNCTUATION.test(text[i - 1])) i -= 1;
	return { quoteEnd, closer: i - 1 };
}

function endOfPunctuation(text: string, at: number): number {
	const punctuation = TRAILING_PUNCTUATION.exec(text.slice(at, at + 20));
	return at + (punctuation ? punctuation[0].length : 0);
}

interface Quotation {
	opener: number;
	closer: number;
	quoteEnd: number;
	markers: SourceMarker[];
}

interface Block extends Quotation {
	end: number;
}

function findBlocks(
	text: string,
	markers: SourceMarker[],
	pairs: Map<number, number>,
	isQuoted: (marker: SourceMarker) => boolean,
): Block[] {
	const candidates: Quotation[] = [];
	let chain: Quotation | null = null;
	for (const marker of markers) {
		const behind = isQuoted(marker) ? null : lookBehind(text, marker.start);
		const opener = behind ? pairs.get(behind.closer) : undefined;
		if (behind && opener !== undefined) {
			chain = {
				opener,
				closer: behind.closer,
				quoteEnd: behind.quoteEnd,
				markers: [marker],
			};
			candidates.push(chain);
		} else if (
			behind &&
			chain &&
			behind.closer === chain.markers[chain.markers.length - 1].end - 1
		) {
			chain.markers.push(marker);
		} else chain = null;
	}

	const blocks: Block[] = [];
	for (const candidate of candidates) {
		const { opener, closer } = candidate;
		let gapStart = opener;
		while (gapStart > 0 && SPACE.test(text[gapStart - 1])) gapStart -= 1;
		const previous: string | undefined = text[gapStart - 1];
		if (previous === "(" || previous === "[") continue;
		const introduced =
			previous === undefined || INTRODUCES_QUOTE.test(previous);
		if (!introduced && closer - opener - 1 < MIN_MID_SENTENCE_QUOTE) continue;
		// The bar ends with the last source that ends its line.
		const chained = [...candidate.markers];
		while (chained.length > 0) {
			const end = endOfPunctuation(text, chained[chained.length - 1].end);
			if (ENDS_LINE.test(text.slice(end))) {
				blocks.push({ ...candidate, markers: chained, end });
				break;
			}
			chained.pop();
		}
	}
	return blocks;
}

const leaf = (
	type: SourceLeaf["type"],
	start: number,
	end: number,
): SourceLeaf => ({
	type,
	start,
	end,
});

// Appends [from, to), hiding the whitespace that touches a block-level node.
function pushText(
	out: SourceNode[],
	text: string,
	from: number,
	to: number,
	afterBlock: boolean,
	beforeBlock: boolean,
) {
	let first = from;
	let last = to;
	if (afterBlock) {
		let i = first;
		while (i < last && BLANK.test(text[i])) i += 1;
		if (i === last) first = last;
		else {
			const lastBreak = text.lastIndexOf("\n", i - 1);
			if (lastBreak >= first) first = lastBreak + 1; // keep the next line's indentation
		}
		if (first > from) out.push(leaf("hidden", from, first));
	}
	if (beforeBlock) {
		let i = last;
		while (i > first && BLANK.test(text[i - 1])) i -= 1;
		if (i === 0 || text.slice(i, last).includes("\n")) last = i;
	}
	if (last > first) out.push(leaf("text", first, last));
	if (to > last) out.push(leaf("hidden", last, to));
}

function sourceNode(
	marker: SourceMarker,
	end: number,
	placement: SourcePlacement,
): SourceCitation {
	const children: SourceNode[] = [
		leaf("hidden", marker.start, marker.bodyStart),
		leaf("text", marker.bodyStart, marker.bodyEnd),
		leaf("hidden", marker.bodyEnd, marker.end),
	];
	if (end > marker.end) children.push(leaf("text", marker.end, end));
	return { type: "source", start: marker.start, end, placement, children };
}

// Fills [from, to) with text and the bands of the markers inside it.
function fill(
	text: string,
	markers: SourceMarker[],
	isQuoted: (marker: SourceMarker) => boolean,
	from: number,
	to: number,
	afterBlock: boolean,
	beforeBlock: boolean,
): SourceNode[] {
	const out: SourceNode[] = [];
	let cursor = from;
	let after = afterBlock;
	for (const marker of markers) {
		if (marker.start < from || marker.end > to) continue;
		let end = Math.min(endOfPunctuation(text, marker.end), to);
		const placement =
			!isQuoted(marker) && ENDS_LINE.test(text.slice(end)) ? "line" : "inline";
		if (placement === "inline") end = marker.end;
		pushText(out, text, cursor, marker.start, after, placement === "line");
		out.push(sourceNode(marker, end, placement));
		cursor = end;
		after = placement === "line";
	}
	pushText(out, text, cursor, to, after, beforeBlock);
	return out;
}

/**
 * How to show the text: a tree that covers all of it, with no gap or overlap.
 * A "hidden" leaf holds only marker syntax or whitespace.
 */
export function layoutSources(text: string): SourceNode[] {
	const markers = findSourceMarkers(text);
	if (markers.length === 0)
		return text.length ? [leaf("text", 0, text.length)] : [];
	const pairs = pairQuotes(text, markers);
	const spans = [...pairs];
	const isQuoted = (m: SourceMarker) =>
		spans.some(([closer, opener]) => opener < m.start && m.start < closer);
	const blocks = findBlocks(text, markers, pairs, isQuoted);

	const out: SourceNode[] = [];
	let cursor = 0;
	let after = false;
	for (const block of blocks) {
		out.push(
			...fill(text, markers, isQuoted, cursor, block.opener, after, true),
		);
		const children = fill(
			text,
			markers,
			() => true,
			block.opener,
			block.quoteEnd,
			false,
			false,
		);
		let at = block.quoteEnd;
		block.markers.forEach((marker, index) => {
			if (marker.start > at) children.push(leaf("hidden", at, marker.start));
			const following = block.markers[index + 1];
			let end = following ? following.start : block.end;
			while (end > marker.end && BLANK.test(text[end - 1])) end -= 1;
			children.push(sourceNode(marker, end, "attached"));
			at = end;
		});
		out.push({ type: "block", start: block.opener, end: at, children });
		cursor = at;
		after = true;
	}
	out.push(...fill(text, markers, isQuoted, cursor, text.length, after, false));
	return out;
}

/** The text with each marker as one space. */
export function stripSources(text: string): string {
	let out = "";
	let cursor = 0;
	for (const m of findSourceMarkers(text)) {
		out += `${text.slice(cursor, m.start)} `;
		cursor = m.end;
	}
	return out + text.slice(cursor);
}

/** Letters and digits only, without the marker syntax: equal before and after a conversion. */
export function wordsOf(text: string): string {
	let out = "";
	let cursor = 0;
	for (const m of findSourceMarkers(text)) {
		out += `${text.slice(cursor, m.start)} ${text.slice(m.bodyStart, m.bodyEnd)} `;
		cursor = m.end;
	}
	out += text.slice(cursor);
	return (out.match(WORDS) ?? []).join(" ");
}

/** The first `budget` counted characters; a marker is kept whole or left out. */
export function clipSources(text: string, budget: number): string {
	let cut = budget;
	let exempt = 0;
	let spent = false;
	for (const m of findSourceMarkers(text)) {
		if (m.start >= cut) break;
		const length = m.end - m.start;
		// Once the exemption is spent, a marker counts like any other text.
		spent = spent || exempt + length > MAX_EXEMPT_LENGTH;
		if (!spent) {
			exempt += length;
			cut += length;
		} else if (m.end > cut) {
			cut = m.start;
			break;
		}
	}
	return text.slice(0, cut);
}

/** Inserts an empty marker at `at` and says where the caret goes. Removes nothing. */
export function insertSource(
	text: string,
	at: number,
): { text: string; caret: number } {
	// A second press while the new marker is still empty must not nest another one.
	const emptyMarker = /\[Fonte:\s*\]/g;
	for (let m = emptyMarker.exec(text); m; m = emptyMarker.exec(text)) {
		const end = m.index + m[0].length;
		if (m.index < at && at < end) return { text, caret: end - 1 };
	}
	const inside = findSourceMarkers(text).find(
		(m) => m.start < at && at < m.end,
	);
	const position = inside ? inside.end : at;
	const before = text.slice(0, position);
	const after = text.slice(position);
	const lead = before === "" || /\s$/.test(before) ? "" : " ";
	const tail = STARTS_WITH_WORD.test(after) ? " " : "";
	return {
		text: `${before}${lead}${OPEN} ]${tail}${after}`,
		caret: before.length + lead.length + OPEN.length + 1,
	};
}
