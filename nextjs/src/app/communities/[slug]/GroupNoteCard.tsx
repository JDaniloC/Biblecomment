"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CommentText } from "@/components/CommentText";
import { TagBadges } from "@/components/TagBadges";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { noteDate, noteReference } from "@/lib/group-note";
import { commentDeepLinkPath } from "@/lib/share-comment";
import { getTagMetaOrNeutral } from "@/lib/tag-meta";
import type { CommunityCommentItem } from "./useGroupNotes";

/** Whether the closed text has more than fits, measured as it is shown. */
function useClipped(open: boolean) {
	const textRef = useRef<HTMLParagraphElement>(null);
	const [clipped, setClipped] = useState(false);
	useEffect(() => {
		const text = textRef.current;
		if (!text || open) return undefined;
		const measure = () => setClipped(text.scrollHeight > text.clientHeight + 1);
		// Reports once on its own, then at every change of width.
		const observer = new ResizeObserver(measure);
		observer.observe(text);
		// A font that arrives late wraps the lines anew in a box of equal size.
		document.fonts.ready.then(measure).catch(() => undefined);
		return () => observer.disconnect();
	}, [open]);
	return { textRef, clipped };
}

/** One note of the group, with the way to where it was written. */
export function GroupNoteCard({ note }: { note: CommunityCommentItem }) {
	const [open, setOpen] = useState(false);
	const { textRef, clipped } = useClipped(open);
	const href = commentDeepLinkPath(note);
	const reference = noteReference(note);
	return (
		<li
			data-testid={`community-comment-${note._id}`}
			className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 border-l-4 rounded-[10px] px-4 py-3.5"
			style={{ borderLeftColor: getTagMetaOrNeutral(note.tags).border }}
		>
			<div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px]">
				<span className="inline-flex items-center gap-1 min-w-0">
					<Link
						href={`/u/${note.username}`}
						className="font-bold text-slate-800 dark:text-slate-100 hover:text-accent truncate py-1 -my-1"
					>
						{note.username}
					</Link>
					<VerifiedBadge verified={note.authorEmailVerified} size="xs" />
				</span>
				<TagBadges tags={note.tags} />
				<span className="ml-auto text-xs text-muted">
					{noteDate(note.createdAt)}
				</span>
			</div>
			{/* Padded for a finger; the margins give the room back to the card. */}
			<p className="-mt-1.5 -mb-1 text-[12.5px]">
				{href ? (
					<Link
						href={href}
						className="inline-block py-2 text-accent hover:underline"
					>
						{reference}, abrir este comentário
					</Link>
				) : (
					<span className="inline-block py-2 text-muted">{reference}</span>
				)}
			</p>
			<p
				ref={textRef}
				data-testid="note-text"
				className={`text-sm leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words ${
					// Each clamp brings its own overflow, so each is told not to scroll.
					open
						? ""
						: "line-clamp-4 sm:line-clamp-3 overflow-clip sm:overflow-clip"
				}`}
			>
				<CommentText text={note.text} bookReference={note.bookReference} />
			</p>
			{(clipped || open) && (
				<button
					type="button"
					data-testid="note-expand"
					aria-expanded={open}
					onClick={() => setOpen((before) => !before)}
					className="block py-2 -mb-2 pr-4 text-[12.5px] font-semibold text-accent hover:underline"
				>
					{open ? "Ler menos" : "Ler mais"}
				</button>
			)}
		</li>
	);
}
