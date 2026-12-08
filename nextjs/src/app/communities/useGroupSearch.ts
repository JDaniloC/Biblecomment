"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useNotification } from "@/contexts/NotificationContext";
import type { ListedCommunity } from "@/lib/public-community";
import { communityService } from "@/services/communities";

/**
 * The pages of the list, filtered by what is typed. Answers can arrive out of
 * order: only the latest request is shown.
 */
export function useGroupSearch(
	initialItems: ListedCommunity[],
	initialTotal: number,
) {
	const { handleNotification } = useNotification();
	const [list, setList] = useState({
		items: initialItems,
		total: initialTotal,
		page: 1,
		/** The words these items were found with. */
		words: "",
	});
	const [typed, setTyped] = useState("");
	const [loading, setLoading] = useState(false);
	const latestRef = useRef(0);

	const load = useCallback(
		async (words: string, page: number, failure: string) => {
			latestRef.current += 1;
			const ticket = latestRef.current;
			setLoading(true);
			try {
				const res = await communityService.list({ page, q: words });
				if (ticket !== latestRef.current) return;
				setList((before) => ({
					items: page > 1 ? [...before.items, ...res.items] : res.items,
					total: res.total,
					page,
					words,
				}));
			} catch {
				if (ticket === latestRef.current) {
					handleNotification("error", failure);
				}
			} finally {
				if (ticket === latestRef.current) setLoading(false);
			}
		},
		[handleNotification],
	);

	// Waits for a pause in the typing. The first render already has its items.
	const startedRef = useRef(false);
	useEffect(() => {
		const words = typed.trim();
		if (!startedRef.current && !words) return undefined;
		startedRef.current = true;
		const timer = setTimeout(() => {
			load(words, 1, "Erro ao buscar grupos.");
		}, 250);
		return () => {
			clearTimeout(timer);
		};
	}, [typed, load]);

	const hasMore = list.items.length < list.total;

	function loadMore() {
		if (loading || !hasMore) return;
		load(list.words, list.page + 1, "Erro ao carregar mais grupos.");
	}

	return {
		items: list.items,
		searching: list.words !== "",
		typed,
		setTyped,
		loading,
		hasMore,
		loadMore,
	};
}
