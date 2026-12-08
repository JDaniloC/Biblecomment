"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { communityService } from "@/services/communities";

const STORAGE_PREFIX = "bc:community-filter:";

export function activeStorageKey(username?: string | null): string {
	return `${STORAGE_PREFIX}${username ?? "anon"}`;
}

/**
 * Stored value is a plain slug string (single active community) or the
 * key is absent (= no active community → all comments in `others`).
 * Legacy multi-select stored a JSON array; treat that as "none" so the
 * old shape degrades gracefully instead of becoming a bogus slug.
 */
export function parseActive(raw: string | null): string | null {
	if (raw === null) return null;
	const v = raw.trim();
	if (!v || v.startsWith("[") || v.startsWith("{")) return null;
	return v;
}

/** Query string for the comment API: `?community=slug` or empty. */
export function activeQueryString(active: string | null): string {
	return active ? `?community=${encodeURIComponent(active)}` : "";
}

const CHANGE_EVENT = "bc:community-filter";

/** Choices the browser would not store: they last as long as the page. */
const unsaved = new Map<string, string | null>();

/** The group chosen on this device, or null. */
export function readActive(username?: string | null): string | null {
	const key = activeStorageKey(username);
	const kept = unsaved.get(key);
	if (kept !== undefined) return kept;
	try {
		return parseActive(localStorage.getItem(key));
	} catch {
		return null;
	}
}

/** Chooses a group, or none, and tells every screen that is listening. */
export function writeActive(
	username: string | null | undefined,
	slug: string | null,
): void {
	const key = activeStorageKey(username);
	try {
		if (slug === null) localStorage.removeItem(key);
		else localStorage.setItem(key, slug);
		unsaved.delete(key);
	} catch {
		// Storage disabled or full (private mode, quota).
		unsaved.set(key, slug);
	}
	window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Changes made here or in another tab. Returns how to stop listening. */
export function subscribeActive(listener: () => void): () => void {
	window.addEventListener(CHANGE_EVENT, listener);
	window.addEventListener("storage", listener);
	return () => {
		window.removeEventListener(CHANGE_EVENT, listener);
		window.removeEventListener("storage", listener);
	};
}

/** The server has no stored choice. */
const noGroup = () => null;

export interface FollowedCommunity {
	slug: string;
	name: string;
}

/**
 * The reader's single active community (plan_community). `active`
 * persists per-username to localStorage as a plain slug; `setActive`
 * (null) clears it, and every screen using the hook follows the change.
 * `followed` lists the user's followed communities to populate the
 * picker. The functions above are unit-tested; the hook just wires them
 * to React (no RTL in this repo).
 *
 * `withFollowed` defaults to true (preserves the picker use case).
 * Consumers that only need `active` to drive a query — e.g. the chapter
 * reader, now that the picker lives in the AppHeader profile dropdown —
 * pass `false` to skip the GET /api/communities/mine round-trip on
 * every chapter load.
 */
export function useActiveCommunity(
	username?: string | null,
	{ withFollowed = true }: { withFollowed?: boolean } = {},
): {
	active: string | null;
	setActive: (slug: string | null) => void;
	followed: FollowedCommunity[];
} {
	const active = useSyncExternalStore(
		subscribeActive,
		() => readActive(username),
		noGroup,
	);
	const [followed, setFollowed] = useState<FollowedCommunity[]>([]);

	useEffect(() => {
		if (!username || !withFollowed) {
			setFollowed([]);
			return;
		}
		let cancelled = false;
		communityService
			.myFollowed()
			.then((list) => {
				if (!cancelled) setFollowed(list);
			})
			.catch(() => {
				if (!cancelled) setFollowed([]);
			});
		return () => {
			cancelled = true;
		};
	}, [username, withFollowed]);

	const setActive = useCallback(
		(slug: string | null) => writeActive(username, slug),
		[username],
	);

	return { active, setActive, followed };
}
