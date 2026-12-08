"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { Verse } from "@/domain/entities/Verse";

/** How long the comment stays marked after it is brought into view. */
const MARKED_MS = 2500;

interface Arrival {
	verses: Verse[];
	openVerse: (verse: Verse) => void;
	openOverview: () => void;
	/** The scrolling list of the comments panel. */
	listRef: RefObject<HTMLDivElement | null>;
	/** The panel has the list that stays: loaded, for the group being read. */
	listReady: boolean;
	/** Changes whenever the list does. */
	comments: unknown;
}

/**
 * Arriving from a link to one comment (`?c=<id>`): the comments of the verse in
 * the address open, or of the whole chapter without one, and that comment is
 * brought into view. The parameter leaves the address at once, so closing the
 * comments, going back or reloading behave as in any visit to the chapter.
 * Without a connection there is nothing to open. Returns the comment to mark.
 */
export function useCommentArrival(arrival: Arrival): string | null {
	const { listRef, listReady, comments } = arrival;
	const latestRef = useRef(arrival);
	const wantedRef = useRef<string | null>(null);
	const [marked, setMarked] = useState<string | null>(null);

	useEffect(() => {
		latestRef.current = arrival;
	});

	useEffect(() => {
		// On the next tick: the router must be listening for the new address,
		// and the group chosen on this device must have been read.
		const timer = window.setTimeout(() => {
			const url = new URL(window.location.href);
			const wanted = url.searchParams.get("c");
			if (!wanted || !navigator.onLine) return;
			url.searchParams.delete("c");
			window.history.replaceState(null, "", url);
			wantedRef.current = wanted;

			const { verses, openVerse, openOverview } = latestRef.current;
			const number = Number(url.hash.slice(1));
			if (!number) {
				openOverview();
				return;
			}
			const verse = verses.find((item) => item.verseNumber === number);
			if (verse) openVerse(verse);
		}, 0);
		return () => window.clearTimeout(timer);
	}, []);

	useEffect(() => {
		if (!wantedRef.current || !listReady) return;
		const cards = listRef.current?.querySelectorAll("[data-comment-id]");
		const card = Array.from(cards ?? []).find(
			(item) => item.getAttribute("data-comment-id") === wantedRef.current,
		);
		if (!card) return;
		setMarked(wantedRef.current);
		wantedRef.current = null;
		card.scrollIntoView({ block: "start" });
	}, [listRef, listReady, comments]);

	useEffect(() => {
		if (!marked) return undefined;
		const timer = window.setTimeout(() => setMarked(null), MARKED_MS);
		return () => window.clearTimeout(timer);
	}, [marked]);

	return marked;
}
