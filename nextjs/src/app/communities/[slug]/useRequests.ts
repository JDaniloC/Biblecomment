"use client";

import { useEffect, useRef, useState } from "react";
import { useNotification } from "@/contexts/NotificationContext";
import { communityService } from "@/services/communities";
import { isBehind, statusOf } from "./request-errors";

export type JoinRequest = Awaited<
	ReturnType<typeof communityService.listRequests>
>[number];

/**
 * The requests to participate, for who leads the group. Asked again with every
 * copy of the page the server sends (`served`).
 */
export function useRequests(
	slug: string,
	leads: boolean,
	served: unknown,
	changes: {
		onApproved: () => void;
		/** The server's answer shows that the page is out of date. */
		onBehind: () => void;
	},
) {
	const { handleNotification } = useNotification();
	const [pending, setPending] = useState<JoinRequest[]>([]);
	// True from the start: an empty list must not read as no request.
	const [loading, setLoading] = useState(true);
	const [failed, setFailed] = useState(false);
	const [saving, setSaving] = useState(false);
	const [version, setVersion] = useState(0);
	// A list asked for before an answer was given would take the answer back.
	const answersRef = useRef(0);

	useEffect(() => {
		if (!leads) return undefined;
		let cancelled = false;
		const answers = answersRef.current;
		communityService
			.listRequests(slug)
			.then((requests) => {
				if (cancelled || answers !== answersRef.current) return;
				setPending(requests);
				setFailed(false);
			})
			.catch(() => {
				if (!cancelled) setFailed(true);
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [leads, slug, version, served]);

	const refresh = () => setVersion((before) => before + 1);

	const drop = (userId: string) =>
		setPending((before) =>
			before.filter((request) => request.userId !== userId),
		);

	/** The row is stale, and that is not a failure. */
	const noLongerPending = (userId: string) => {
		drop(userId);
		handleNotification("info", "Esse pedido não está mais pendente.");
	};

	/**
	 * A request taken back, or seen to by another leader, is no longer pending:
	 * refusing it answers 404, and approving it changes nothing. `action` says
	 * whether it did what was asked.
	 */
	async function answer(
		userId: string,
		action: () => Promise<boolean>,
		failure: string,
	) {
		if (saving) return;
		setSaving(true);
		answersRef.current += 1;
		try {
			if (await action()) {
				drop(userId);
			} else {
				noLongerPending(userId);
				changes.onBehind();
			}
		} catch (err) {
			if (statusOf(err) === 404) noLongerPending(userId);
			else handleNotification("error", failure);
			if (isBehind(err)) changes.onBehind();
		} finally {
			setSaving(false);
			// Brings in whatever a list set aside above had to say.
			refresh();
		}
	}

	const approve = (userId: string) =>
		answer(
			userId,
			async () => {
				// Unchanged when it was not pending: then nobody is new.
				const { changed } = await communityService.approve(slug, userId);
				if (changed) changes.onApproved();
				return changed;
			},
			"Erro ao aprovar.",
		);

	const reject = (userId: string) =>
		answer(
			userId,
			async () => {
				await communityService.reject(slug, userId);
				return true;
			},
			"Erro ao recusar.",
		);

	return {
		pending,
		loading,
		failed,
		saving,
		approve,
		reject,
		refresh,
	};
}
