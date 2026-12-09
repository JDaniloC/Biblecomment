"use client";

import { useEffect, useState } from "react";
import { useNotification } from "@/contexts/NotificationContext";
import { communityService } from "@/services/communities";
import { statusOf } from "./request-errors";

export type JoinRequest = Awaited<
	ReturnType<typeof communityService.listRequests>
>[number];

/** The requests to participate, for who leads the group. */
export function useRequests(
	slug: string,
	leads: boolean,
	onApproved: () => void,
) {
	const { handleNotification } = useNotification();
	const [pending, setPending] = useState<JoinRequest[]>([]);
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (!leads) return undefined;
		let cancelled = false;
		communityService
			.listRequests(slug)
			.then((requests) => {
				if (!cancelled) setPending(requests);
			})
			.catch(() => undefined);
		return () => {
			cancelled = true;
		};
	}, [leads, slug]);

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
		try {
			await action();
			drop(userId);
		} catch (err) {
			if (statusOf(err) === 404) {
				drop(userId);
				handleNotification("info", "Essa solicitação não está mais pendente.");
			} else {
				handleNotification("error", failure);
			}
		} finally {
			setSaving(false);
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

	return { pending, saving, approve, reject };
}
