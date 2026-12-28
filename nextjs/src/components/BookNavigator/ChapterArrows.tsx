"use client";

import Link from "next/link";
import { chapterHref, type ChapterRef } from "@/lib/bible-nav";

/**
 * Previous / next chapter floating beside the reading column (lg up, where there is
 * room). The caller hides them while a side panel is open.
 */
export function ChapterArrows({
	prev,
	next,
}: {
	prev: ChapterRef | null;
	next: ChapterRef | null;
}) {
	return (
		<>
			{prev && <Arrow side="prev" target={prev} />}
			{next && <Arrow side="next" target={next} />}
		</>
	);
}

function Arrow({
	side,
	target,
}: {
	side: "prev" | "next";
	target: ChapterRef;
}) {
	const destination = `${target.name} ${target.chapter}`;
	const label = `${side === "prev" ? "Capítulo anterior" : "Próximo capítulo"}: ${destination}`;
	// Half the reading column plus 68px; max() keeps them on screen when text is zoomed.
	const offset = "max(8px, calc(50% - var(--bc-measure, 680px) / 2 - 68px))";
	return (
		<Link
			href={chapterHref(target)}
			prefetch={false}
			aria-label={label}
			data-testid={`chapter-arrow-${side}`}
			style={side === "prev" ? { left: offset } : { right: offset }}
			className="group fixed top-1/2 z-20 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 no-underline shadow-sm transition hover:border-brand hover:text-accent dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 lg:flex"
		>
			<svg
				width="22"
				height="22"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
				strokeLinejoin="round"
				aria-hidden="true"
			>
				<polyline
					points={side === "prev" ? "15 18 9 12 15 6" : "9 18 15 12 9 6"}
				/>
			</svg>
			<span
				aria-hidden="true"
				className="pointer-events-none absolute top-full mt-1.5 whitespace-nowrap rounded-md bg-slate-800 px-2 py-1 text-xs font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 dark:bg-slate-700"
			>
				{destination}
			</span>
		</Link>
	);
}
