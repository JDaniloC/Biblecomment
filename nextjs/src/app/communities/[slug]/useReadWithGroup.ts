"use client";

import { useEffect, useRef, useState } from "react";
import { useNotification } from "@/contexts/NotificationContext";
import { useActiveCommunity } from "@/lib/hooks/useCommunityFilter";
import { communityService } from "@/services/communities";

/** Set when a visitor asks to sign in to read with a group. This tab only. */
const INTENT_KEY = "bc:read-intent";

export function rememberReadIntent(slug: string): void {
	try {
		sessionStorage.setItem(INTENT_KEY, slug);
	} catch {
		// Storage disabled: signing in still brings the visitor back here.
	}
}

/** True once, for the group the visitor asked to read with. */
function takeReadIntent(slug: string): boolean {
	try {
		if (sessionStorage.getItem(INTENT_KEY) !== slug) return false;
		sessionStorage.removeItem(INTENT_KEY);
		return true;
	} catch {
		return false;
	}
}

export const READ_FAILURE = "Não foi possível ligar o grupo.";

/**
 * Starting to read with a group, from its page or from the list: it goes on the
 * viewer's list and, once that is saved, becomes the one being read with.
 */
export async function followAndRead(
	slug: string,
	setActive: (slug: string) => void,
	onSaved: () => void,
): Promise<void> {
	await communityService.follow(slug);
	onSaved();
	setActive(slug);
}

/**
 * Reading with one group: whether it is on the viewer's list, whether it is
 * the one being read with, and how to change either. Opening the page changes
 * nothing; a visitor who asked for it before signing in gets it on return.
 */
export function useReadWithGroup(
	slug: string,
	username: string | undefined,
	initialFollowing: boolean,
) {
	const { handleNotification } = useNotification();
	const { active, setActive } = useActiveCommunity(username, {
		withFollowed: false,
	});
	const [following, setFollowing] = useState(initialFollowing);
	const [busy, setBusy] = useState(false);
	// Once the viewer acts, an answer asked for before that is out of date.
	const actedRef = useRef(false);

	useEffect(() => {
		if (!username) return undefined;
		let cancelled = false;
		communityService
			.myFollowStatus(slug)
			.then((answer) => {
				if (!cancelled && !actedRef.current) setFollowing(answer.following);
			})
			.catch(() => undefined);
		return () => {
			cancelled = true;
		};
	}, [username, slug]);

	/** A change to the viewer's list, which the screen shows once it is saved. */
	async function change(action: () => Promise<void>, failure: string) {
		actedRef.current = true;
		setBusy(true);
		try {
			await action();
		} catch {
			handleNotification("error", failure);
		} finally {
			setBusy(false);
		}
	}

	/** Stops reading with this group, if it is the one being read with. */
	const forget = () => {
		if (active === slug) setActive(null);
	};

	const start = () =>
		change(
			() => followAndRead(slug, setActive, () => setFollowing(true)),
			READ_FAILURE,
		);

	const removeFromList = () =>
		change(async () => {
			await communityService.unfollow(slug);
			setFollowing(false);
			forget();
		}, "Não foi possível tirar o grupo da sua lista.");

	useEffect(() => {
		if (username && takeReadIntent(slug)) start();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [username, slug]);

	return {
		following,
		reading: Boolean(username) && following && active === slug,
		busy,
		start,
		stop: () => setActive(null),
		removeFromList,
		forget,
	};
}
