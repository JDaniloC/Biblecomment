"use client";

import { useEffect, useRef, useState } from "react";
import { useNotification } from "@/contexts/NotificationContext";
import { communityService } from "@/services/communities";
import { statusOf } from "./request-errors";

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
	onApproved: () => void,
	served: unknown,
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

	/**
	 * Approving and refusing answer 404 when the request is no longer pending
	 * (another leader saw to it, or the account is gone): the row is stale, and
	 * that is not a failure.
	 */
	async function answer(
		userId: string,
		action: () => Promise<void>,
		failure: string,
	) {
		if (saving) return;
		setSaving(true);
		answersRef.current += 1;
		try {
			await action();
			drop(userId);
		} catch (err) {
			if (statusOf(err) === 404) {
				drop(userId);
				handleNotification("info", "Esse pedido não está mais pendente.");
			} else {
				handleNotification("error", failure);
			}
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
				// Unchanged when already approved: then nobody is new.
				const { changed } = await communityService.approve(slug, userId);
				if (changed) onApproved();
			},
			"Erro ao aprovar.",
		);

	const reject = (userId: string) =>
		answer(
			userId,
			() => communityService.reject(slug, userId),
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
