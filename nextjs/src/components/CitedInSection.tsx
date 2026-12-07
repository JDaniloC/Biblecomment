"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { isPlainClick, MARK } from "@/components/CommentText";
import { referenceHref, referenceLabel } from "@/lib/bible-references";
import { getTagMetaOrNeutral } from "@/lib/tag-meta";
import type { VerseCitation } from "@/lib/citations";
import { commentsService } from "@/services/comments";

// A citation has no category of its own: it takes the neutral comment's colour.
const CARD_BORDER = getTagMetaOrNeutral([]).border;

interface ListProps {
	citations: VerseCitation[];
	className?: string;
	/** Return true when the screen showed the origin itself. */
	onOpen: (citation: VerseCitation) => boolean;
}

export function CitationList({ citations, className, onOpen }: ListProps) {
	const total = citations.length;
	return (
		<details
			data-testid="cited-in"
			className={`group border-t border-slate-200 dark:border-slate-700 ${className ?? ""}`}
		>
			{/* Edge to edge in a scrolling panel: the focus ring is drawn inwards, or
          the panel clips it. "!" because the global ring is outside any layer. */}
			<summary className="flex items-center gap-2 px-6 py-3.5 text-[13px] font-semibold text-muted hover:text-accent list-none [&::-webkit-details-marker]:hidden focus-visible:-outline-offset-2!">
				<svg
					width="13"
					height="13"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					strokeWidth="2"
					strokeLinecap="round"
					strokeLinejoin="round"
					aria-hidden="true"
					className="shrink-0 group-open:rotate-90"
				>
					<polyline points="9 18 15 12 9 6" />
				</svg>
				Citado em {total} {total === 1 ? "comentário" : "comentários"}
			</summary>
			<ul className="px-6 pb-6 space-y-[12px]">
				{citations.map((citation) => (
					<li
						key={citation.commentId}
						data-testid="citation"
						// The comment card's look: `bc-card` follows a coloured page.
						className="bc-card bg-white dark:bg-slate-900 border border-l-4 border-solid rounded-r-lg shadow-[0px_1px_4px_0px_rgba(0,0,0,0.06)] px-[18px] py-3"
						style={{ borderColor: CARD_BORDER }}
					>
						<div className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
							<Link
								href={referenceHref(citation)}
								prefetch={false}
								className="inline-block py-1 font-semibold text-accent hover:underline"
								onClick={(event) => {
									if (isPlainClick(event) && onOpen(citation))
										event.preventDefault();
								}}
							>
								{citation.verse === undefined
									? `${referenceLabel(citation)} · visão geral`
									: referenceLabel(citation)}
							</Link>
							{/* A username can be 40 characters with nowhere to break. */}
							<Link
								href={`/u/${citation.username}`}
								className="ml-auto min-w-0 py-1 wrap-anywhere font-semibold text-slate-800 dark:text-slate-100 hover:underline"
							>
								{citation.username}
							</Link>
						</div>
						<p className="bc-text m-0 text-[13px] leading-5 text-gray-700 dark:text-gray-300 wrap-anywhere">
							{citation.excerpt.before}
							<mark className={MARK}>{citation.excerpt.match}</mark>
							{citation.excerpt.after}
						</p>
					</li>
				))}
			</ul>
		</details>
	);
}

interface SectionProps extends Omit<ListProps, "citations"> {
	abbrev: string;
	chapter: number;
	verse: number;
	/** Stays mounted while hidden, so it loads alongside the verse's comments. */
	hidden: boolean;
}

/**
 * "Citado em N comentários", under a verse's own comments. It loads apart from
 * them and shows nothing at all until there is something: no spinner, no error.
 * The caller keys it by verse, so another verse starts empty and closed.
 */
export function CitedInSection({
	abbrev,
	chapter,
	verse,
	hidden,
	...list
}: SectionProps) {
	const [citations, setCitations] = useState<VerseCitation[]>([]);

	useEffect(() => {
		let gone = false;
		commentsService
			.getCitations(abbrev, chapter, verse)
			.then((found) => {
				if (!gone) setCitations(found);
			})
			// An extra: the comments above must not be disturbed by its failure.
			.catch(() => undefined);
		return () => {
			gone = true;
		};
	}, [abbrev, chapter, verse]);

	if (hidden || citations.length === 0) return null;
	return <CitationList citations={citations} {...list} />;
}
