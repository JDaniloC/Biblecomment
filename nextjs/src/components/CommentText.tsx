// No "use client": server pages render this too.
import type { MouseEvent, ReactNode } from "react";
import Link from "next/link";
import {
	findBibleReferences,
	referenceContext,
	referenceHref,
	referenceLabel,
	type BibleReference,
} from "@/lib/bible-references";

interface CommentTextProps {
	text: string;
	/** The comment's own passage ("Gn 1:1"), which resolves "v. 2" and "cap. 3". */
	bookReference: string;
	/** Excerpt to mark, as character offsets into `text`. */
	highlight?: { start?: number; end?: number };
	/** Return true when the screen showed the passage itself. Client callers only. */
	onReference?: (reference: BibleReference) => boolean;
}

const MARK = "bg-brand-soft text-inherit rounded px-0.5";

function excerptRange(
	length: number,
	{ start, end }: { start?: number; end?: number } = {},
): [number, number] {
	const valid =
		typeof start === "number" &&
		typeof end === "number" &&
		start >= 0 &&
		start < end &&
		end <= length;
	return valid ? [start, end] : [0, 0];
}

// A modified click asks for a new tab or window: leave it to the browser.
const isPlainClick = (event: MouseEvent) =>
	event.button === 0 &&
	!event.metaKey &&
	!event.ctrlKey &&
	!event.shiftKey &&
	!event.altKey;

/**
 * A comment's text with its Bible references as links. It adds no characters of
 * its own, because discussion excerpts are stored as offsets into the text.
 * A caller that clamps it also sets `overflow-clip`: otherwise focusing a hidden
 * link scrolls the preview away from the start of the comment.
 */
export function CommentText({
	text,
	bookReference,
	highlight,
	onReference,
}: CommentTextProps) {
	const references = findBibleReferences(text, referenceContext(bookReference));
	const [from, to] = excerptRange(text.length, highlight);

	// Pieces change at link edges, and at excerpt edges that fall outside a link.
	const cuts = new Set([0, text.length]);
	for (const { start, end } of references) cuts.add(start).add(end);
	for (const edge of [from, to]) {
		if (!references.some((r) => r.start < edge && edge < r.end)) cuts.add(edge);
	}
	const edges = [...cuts].sort((a, b) => a - b);

	// For a link that the excerpt starts or ends inside of.
	const markPart = (start: number, end: number): ReactNode => {
		const left = Math.max(start, from);
		const right = Math.min(end, to);
		if (left >= right) return text.slice(start, end);
		return [
			text.slice(start, left),
			<mark key={left} className={MARK}>
				{text.slice(left, right)}
			</mark>,
			text.slice(right, end),
		];
	};

	const link = (reference: BibleReference, children: ReactNode) => (
		<Link
			key={reference.start}
			href={referenceHref(reference)}
			prefetch={false}
			title={referenceLabel(reference)}
			data-testid="bible-ref"
			className="text-accent underline decoration-dotted underline-offset-2 hover:decoration-solid whitespace-nowrap"
			onClick={
				onReference
					? (event: MouseEvent) => {
							if (isPlainClick(event) && onReference(reference)) {
								event.preventDefault();
							}
						}
					: undefined
			}
		>
			{children}
		</Link>
	);

	const output: ReactNode[] = [];
	let marked: ReactNode[] = [];
	const closeMark = (at: number) => {
		if (marked.length === 0) return;
		output.push(
			<mark key={`mark-${at}`} className={MARK}>
				{marked}
			</mark>,
		);
		marked = [];
	};

	for (let i = 1; i < edges.length; i += 1) {
		const [start, end] = [edges[i - 1], edges[i]];
		const reference = references.find((r) => r.start === start);
		const inside = start >= from && end <= to;
		let piece: ReactNode = text.slice(start, end);
		if (reference)
			piece = link(reference, inside ? piece : markPart(start, end));

		if (inside) {
			marked.push(piece);
		} else {
			closeMark(start);
			output.push(piece);
		}
	}
	closeMark(text.length);

	return output;
}
