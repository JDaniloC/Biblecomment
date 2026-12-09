"use client";

import { useEffect, useRef, useState } from "react";
import { useNotification } from "@/contexts/NotificationContext";

export interface CommunityCommentItem {
	_id: string;
	text: string;
	username: string;
	bookReference: string;
	/** About the whole chapter, not the verse it is stored under. */
	onTitle?: boolean;
	tags: string[];
	createdAt: string | null;
	authorEmailVerified?: boolean;
}

interface NotesPage {
	items: CommunityCommentItem[];
	total: number;
}

interface NotesList extends NotesPage {
	page: number;
	/** What these items were searched for. */
	words: string;
	/** The group's notes have changed since they came. */
	stale?: boolean;
}

async function fetchNotes(
	slug: string,
	page: number,
	words: string,
): Promise<NotesPage> {
	const query = new URLSearchParams({ page: String(page) });
	if (words) query.set("q", words);
	const res = await fetch(`/api/communities/${slug}/comments?${query}`);
	if (!res.ok) throw new Error("fetch failed");
	return res.json();
}

/**
 * The notes of a group: its pages and the search over them. The first page with
 * no search is the one the server sent.
 */
export function useGroupNotes(
	slug: string,
	initialItems: CommunityCommentItem[],
	initialTotal: number,
) {
	const { handleNotification } = useNotification();
	const [list, setList] = useState<NotesList>({
		items: initialItems,
		total: initialTotal,
		page: 1,
		words: "",
	});
	const [typed, setTyped] = useState("");
	const [words, setWords] = useState("");
	/** The words of a search that could not be done. */
	const [failedFor, setFailedFor] = useState("");
	const [tries, setTries] = useState(0);
	/** The list a further page is on its way to. */
	const [growing, setGrowing] = useState<NotesList | null>(null);

	// A new copy of the page: the group's notes may have changed.
	const [served, setServed] = useState(initialItems);
	if (served !== initialItems) {
		setServed(initialItems);
		setList((before) =>
			before.words
				? { ...before, stale: true }
				: { items: initialItems, total: initialTotal, page: 1, words: "" },
		);
	}

	// Waits for a pause in the typing.
	useEffect(() => {
		const timer = setTimeout(() => setWords(typed.trim()), 250);
		return () => {
			clearTimeout(timer);
		};
	}, [typed]);

	useEffect(() => {
		// What is on screen answers these words.
		if (words === list.words && !list.stale) return undefined;
		if (!words) {
			// Nothing to ask for, with or without a connection.
			setList({
				items: initialItems,
				total: initialTotal,
				page: 1,
				words: "",
			});
			return undefined;
		}
		let cancelled = false;
		fetchNotes(slug, 1, words)
			.then((found) => {
				if (cancelled) return;
				setList({ items: found.items, total: found.total, page: 1, words });
				setFailedFor("");
			})
			.catch(() => {
				if (!cancelled) setFailedFor(words);
			});
		return () => {
			cancelled = true;
		};
	}, [words, list.words, list.stale, tries, slug, initialItems, initialTotal]);

	// For an answer that arrives after the list has changed.
	const onScreenRef = useRef(list);
	useEffect(() => {
		onScreenRef.current = list;
	}, [list]);

	const hasMore = list.items.length < list.total;
	const loading = growing === list;

	/** The next page of the list on screen, added to that list only. */
	async function loadMore() {
		if (loading || !hasMore) return;
		const asked = list;
		const page = asked.page + 1;
		setGrowing(asked);
		try {
			const found = await fetchNotes(slug, page, asked.words);
			setList((now) =>
				now === asked
					? { ...asked, items: [...asked.items, ...found.items], page }
					: now,
			);
		} catch {
			if (onScreenRef.current === asked) {
				handleNotification("error", "Erro ao carregar mais comentários.");
			}
		} finally {
			setGrowing((before) => (before === asked ? null : before));
		}
	}

	return {
		items: list.items,
		searched: list.words,
		typed,
		setTyped,
		/** What was asked for and could not be searched; empty otherwise. */
		failed: failedFor === words && words !== list.words ? words : "",
		retry() {
			setFailedFor("");
			setTries((before) => before + 1);
		},
		loading,
		hasMore,
		loadMore,
	};
}
