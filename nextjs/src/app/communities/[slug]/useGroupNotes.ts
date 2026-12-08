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

/** The notes of a group: its pages and the search over them. */
export function useGroupNotes(
	slug: string,
	initialItems: CommunityCommentItem[],
	initialTotal: number,
) {
	const { handleNotification } = useNotification();
	const [list, setList] = useState({
		items: initialItems,
		total: initialTotal,
		page: 1,
		/** What these items were searched for. */
		words: "",
	});
	const [typed, setTyped] = useState("");
	const [words, setWords] = useState("");
	const [loading, setLoading] = useState(false);

	// Waits for a pause in the typing.
	useEffect(() => {
		const timer = setTimeout(() => setWords(typed.trim()), 250);
		return () => {
			clearTimeout(timer);
		};
	}, [typed]);

	// The first render already has its items.
	const searchedRef = useRef(false);
	useEffect(() => {
		if (!searchedRef.current && !words) return undefined;
		searchedRef.current = true;
		let cancelled = false;
		fetchNotes(slug, 1, words)
			.then((found) => {
				if (cancelled) return;
				setList({ items: found.items, total: found.total, page: 1, words });
			})
			.catch(() => undefined);
		return () => {
			cancelled = true;
		};
	}, [words, slug]);

	const hasMore = list.items.length < list.total;

	async function loadMore() {
		if (loading || !hasMore) return;
		setLoading(true);
		try {
			const page = list.page + 1;
			const found = await fetchNotes(slug, page, words);
			setList((before) => ({
				...before,
				items: [...before.items, ...found.items],
				page,
			}));
		} catch {
			handleNotification("error", "Erro ao carregar mais comentários.");
		} finally {
			setLoading(false);
		}
	}

	return {
		items: list.items,
		searched: list.words,
		typed,
		setTyped,
		loading,
		hasMore,
		loadMore,
	};
}
