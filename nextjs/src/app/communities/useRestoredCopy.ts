"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** The server's copies of the page that have been on screen. */
const shownCopies = new Set<number>();

/**
 * Going back brings a page as the server made it before, without what has been
 * chosen since: a copy that comes on screen a second time is asked for again,
 * when there is a connection to ask over. `madeAt` tells the copies apart.
 */
export function useRestoredCopy(madeAt: number): void {
	const router = useRouter();
	useEffect(() => {
		if (shownCopies.has(madeAt) && navigator.onLine) router.refresh();
		shownCopies.add(madeAt);
	}, [madeAt, router]);
}
