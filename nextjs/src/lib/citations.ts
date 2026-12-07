/**
 * Which verses a comment cites, and the excerpt that shows where. Pure, so the
 * server index, the use case and the reader agree with the links CommentText
 * draws.
 */
import {
	findBibleReferences,
	referenceContext,
	type BibleReference,
} from "./bible-references";
import { findSourceMarkers } from "./comment-sources";

/** A longer range points at a passage rather than at each of its verses. */
export const MAX_CITED_VERSES = 10;

/** Characters shown on each side of the citing reference. */
const EXCERPT_CONTEXT = 80;

export interface VerseCitation {
	commentId: string;
	username: string;
	/** Where the citing comment was written. No verse = chapter overview. */
	abbrev: string;
	chapter: number;
	verse?: number;
	excerpt: { before: string; match: string; after: string };
}

export interface ChapterId {
	abbrev: string;
	chapter: number;
}

export const chapterKey = (abbrev: string, chapter: number) =>
	`${abbrev} ${chapter}`;

export const verseKey = (abbrev: string, chapter: number, verse: number) =>
	`${chapterKey(abbrev, chapter)}:${verse}`;

/**
 * The comment's references, which is what CommentText links. Inside a source
 * only those that name their book count: "cap. 3" there is a chapter of the
 * cited work. So each source is read on its own, without the comment's passage
 * or the books named around it.
 */
export function commentReferences(
	text: string,
	bookReference: string,
): BibleReference[] {
	const references = findBibleReferences(text, referenceContext(bookReference));
	const markers = findSourceMarkers(text);
	if (markers.length === 0) return references;

	const inSource = (r: BibleReference) =>
		markers.some((m) => r.start >= m.start && r.end <= m.end);
	const named = markers.flatMap(({ start, end }) =>
		findBibleReferences(text.slice(start, end), null).map((r) => ({
			...r,
			start: r.start + start,
			end: r.end + start,
		})),
	);
	return [...references.filter((r) => !inSource(r)), ...named].sort(
		(a, b) => a.start - b.start,
	);
}

/** Chapters whose length is needed to size a range that runs into the next one. */
export const crossingChapters = (references: BibleReference[]): ChapterId[] =>
	references
		.filter((r) => r.verse !== undefined && r.chapterEnd === r.chapter + 1)
		.map(({ abbrev, chapter }) => ({ abbrev, chapter }));

/** The verses a reference covers, as runs inside one chapter each. */
function versesOf(reference: BibleReference, lastVerses: Map<string, number>) {
	const { abbrev, chapter, verse, verseEnd, chapterEnd } = reference;
	// A reference to whole chapters cites no verse in particular.
	if (verse === undefined) return [];
	if (chapterEnd === undefined)
		return [{ chapter, from: verse, to: verseEnd ?? verse }];

	const last = lastVerses.get(chapterKey(abbrev, chapter));
	if (chapterEnd !== chapter + 1 || verseEnd === undefined) return [];
	if (last === undefined || verse > last) return [];
	return [
		{ chapter, from: verse, to: last },
		{ chapter: chapterEnd, from: 1, to: verseEnd },
	];
}

/** verseKey -> first reference covering it. */
export function citedVerses(
	references: BibleReference[],
	lastVerses: Map<string, number>,
): Map<string, BibleReference> {
	const cited = new Map<string, BibleReference>();
	for (const reference of references) {
		const spans = versesOf(reference, lastVerses);
		const size = spans.reduce((sum, span) => sum + span.to - span.from + 1, 0);
		if (size > MAX_CITED_VERSES) continue;
		for (const span of spans) {
			for (let v = span.from; v <= span.to; v += 1) {
				const key = verseKey(reference.abbrev, span.chapter, v);
				if (!cited.has(key)) cited.set(key, reference);
			}
		}
	}
	return cited;
}

const oneLine = (text: string) => text.replace(/\s+/g, " ");

// A cut side loses the word that the cut broke, unless that is all it has.
function textBefore(text: string, start: number): string {
	const from = start - EXCERPT_CONTEXT;
	if (from <= 0) return oneLine(text.slice(0, start)).trimStart();

	let slice = text.slice(from, start);
	const space = slice.search(/\s/);
	if (!/\s/.test(text[from - 1]) && space !== -1) slice = slice.slice(space);
	// The space that separates the reference from the ellipsis stays.
	return `…${oneLine(slice).replace(/^ (?=.)/, "")}`;
}

function textAfter(text: string, end: number): string {
	const to = end + EXCERPT_CONTEXT;
	if (to >= text.length) return oneLine(text.slice(end)).trimEnd();

	let slice = text.slice(end, to);
	const word = /\s\S*$/.exec(slice);
	if (!/\s/.test(text[to]) && word) slice = slice.slice(0, word.index + 1);
	const line = oneLine(slice);
	return `${line.length > 1 ? line.trimEnd() : line}…`;
}

/** The reference written at [start, end) with a little of the text around it. */
export function citationExcerpt(
	text: string,
	start: number,
	end: number,
): VerseCitation["excerpt"] {
	return {
		before: textBefore(text, start),
		match: oneLine(text.slice(start, end)),
		after: textAfter(text, end),
	};
}
