// No "use client": server pages render this too.
import { Fragment, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import {
	findBibleReferences,
	referenceContext,
	referenceHref,
	referenceLabel,
	type BibleReference,
} from "@/lib/bible-references";
import {
	findSourceMarkers,
	layoutSources,
	type SourceCitation,
	type SourceNode,
	type SourcePlacement,
} from "@/lib/comment-sources";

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

// Sources. Inside a clamped preview everything is flattened to inline: older
// WebKit clamps each block on its own and paints lines over each other. Every
// class is written out so that Tailwind finds it.
const LAYOUT_SPACE =
	"hidden in-[:is(.line-clamp-2,.line-clamp-4,.line-clamp-6)]:inline";
const SYNTAX = "sr-only whitespace-pre!";
const QUOTE =
	"block border-l-[3px] border-accent pl-3 in-[:is(.line-clamp-2,.line-clamp-4,.line-clamp-6)]:inline in-[:is(.line-clamp-2,.line-clamp-4,.line-clamp-6)]:border-0 in-[:is(.line-clamp-2,.line-clamp-4,.line-clamp-6)]:p-0";
// `relative` keeps the sr-only syntax next to its source. Highlighted text gets
// its own colour: the muted one is too faint over the mark.
const SOURCE =
	"relative wrap-anywhere [&_mark]:text-slate-600 dark:[&_mark]:text-slate-300";
const PLACEMENT: Record<SourcePlacement, string> = {
	attached:
		"mt-1 block text-xs font-normal not-italic leading-normal text-muted in-[:is(.line-clamp-2,.line-clamp-4,.line-clamp-6)]:inline in-[:is(.line-clamp-2,.line-clamp-4,.line-clamp-6)]:ml-1",
	line: "block rounded-lg bg-slate-100 dark:bg-slate-800 py-1.5 pl-7 pr-2.5 text-xs font-normal not-italic leading-normal text-muted print:border print:border-slate-300 in-[:is(.line-clamp-2,.line-clamp-4,.line-clamp-6)]:inline in-[:is(.line-clamp-2,.line-clamp-4,.line-clamp-6)]:p-0 in-[:is(.line-clamp-2,.line-clamp-4,.line-clamp-6)]:bg-transparent!",
	inline:
		"box-decoration-clone rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 pl-5! text-xs font-normal not-italic text-muted print:border print:border-slate-300 in-[:is(.line-clamp-2,.line-clamp-4,.line-clamp-6)]:pl-1.5!",
};
// Absolute, so the icon of an inline band never wraps onto a line of its own.
const ICON = {
	line: "absolute left-2.5 top-2 in-[:is(.line-clamp-2,.line-clamp-4,.line-clamp-6)]:hidden",
	inline:
		"absolute left-1.5 top-1 in-[:is(.line-clamp-2,.line-clamp-4,.line-clamp-6)]:hidden",
};

const bookIcon = (className: string) => (
	<svg
		width="12"
		height="12"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		strokeWidth="2"
		aria-hidden="true"
		focusable="false"
		className={className}
	>
		<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5z" />
		<path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
	</svg>
);

/**
 * The comment's references. Inside a source only those that name their book
 * count: "cap. 3" there is a chapter of the cited work. So each source is read
 * on its own, without the comment's passage or the books named around it.
 */
function commentReferences(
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
 * A comment's text with its Bible references as links and its "[Fonte: …]"
 * markers drawn as sources. It adds no characters of its own and drops none (the
 * syntax is hidden with CSS), because discussion excerpts are stored as offsets
 * into the text.
 * A caller that clamps it uses `line-clamp-2`, `-4` or `-6`, which are the
 * classes that flatten the sources, and also sets `overflow-clip`: otherwise
 * focusing a hidden link scrolls the preview away from the start of the comment.
 */
export function CommentText({
	text,
	bookReference,
	highlight,
	onReference,
}: CommentTextProps) {
	const references = commentReferences(text, bookReference);
	const [from, to] = excerptRange(text.length, highlight);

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

	// The characters of [first, last): no link or mark crosses its edges.
	const run = (first: number, last: number): ReactNode[] => {
		const within = references.filter((r) => r.start >= first && r.end <= last);

		// Pieces change at link edges, and at excerpt edges that fall outside a link.
		const cuts = new Set([first, last]);
		for (const { start, end } of within) cuts.add(start).add(end);
		for (const edge of [from, to]) {
			const free = !within.some((r) => r.start < edge && edge < r.end);
			if (edge > first && edge < last && free) cuts.add(edge);
		}
		const edges = [...cuts].sort((a, b) => a - b);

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
			const reference = within.find((r) => r.start === start);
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
		closeMark(last);
		return output;
	};

	// A bar or a band keeps away from the text before and after it.
	const margins = (start: number, end: number) =>
		`${start === 0 ? "" : " mt-1.5"}${end === text.length ? "" : " mb-1.5"}`;

	const source = (node: SourceCitation): ReactNode => {
		const [open, body, close, punctuation] = node.children;
		const syntax = ({ start, end }: SourceNode) => (
			<span key={start} className={SYNTAX}>
				{run(start, end)}
			</span>
		);
		const words = (
			<Fragment key={body.start}>{run(body.start, body.end)}</Fragment>
		);
		const after = punctuation && (
			<Fragment key={punctuation.start}>
				{run(punctuation.start, punctuation.end)}
			</Fragment>
		);
		const attributes = {
			"data-testid": "comment-source",
			"data-placement": node.placement,
		};

		if (node.placement === "attached") {
			return (
				<cite
					key={node.start}
					{...attributes}
					className={`${SOURCE} ${PLACEMENT.attached}`}
				>
					{[syntax(open), words, syntax(close), after]}
				</cite>
			);
		}
		const spacing =
			node.placement === "line" ? margins(node.start, node.end) : "";
		return (
			<span
				key={node.start}
				{...attributes}
				className={`${SOURCE} ${PLACEMENT[node.placement]}${spacing}`}
			>
				{bookIcon(ICON[node.placement])}
				{syntax(open)}
				<cite className="not-italic">{words}</cite>
				{syntax(close)}
				{after}
			</span>
		);
	};

	const draw = (node: SourceNode): ReactNode => {
		if (node.type === "source") return source(node);
		if (node.type === "block") {
			return (
				<span
					key={node.start}
					data-testid="comment-quote"
					className={`${QUOTE}${margins(node.start, node.end)}`}
				>
					{node.children.map(draw)}
				</span>
			);
		}
		if (node.type === "hidden") {
			return (
				<span key={node.start} className={LAYOUT_SPACE}>
					{run(node.start, node.end)}
				</span>
			);
		}
		return <Fragment key={node.start}>{run(node.start, node.end)}</Fragment>;
	};

	return <>{layoutSources(text).map(draw)}</>;
}
