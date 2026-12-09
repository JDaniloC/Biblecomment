"use client";

import { useEffect, useState } from "react";
import { useConfirm } from "@/contexts/ConfirmContext";
import { useNotification } from "@/contexts/NotificationContext";
import { communityService } from "@/services/communities";
import { statusOf } from "./request-errors";

export type Status = "none" | "pending" | "approved";
export type Role = "member" | "moderator";

/**
 * The viewer's part in a group, which is about their own comments: asking to
 * participate, taking the request back and leaving. Also how many take part.
 */
export function useMembership({
	served,
	signedIn,
	initialStatus,
	initialRole,
	onLeft,
}: {
	/** The group as the server last sent it. */
	served: { slug: string; memberCount: number };
	signedIn: boolean;
	initialStatus: Status;
	initialRole: Role;
	/** Their comments are no longer among the group's. */
	onLeft: () => void;
}) {
	const { slug } = served;
	const { handleNotification } = useNotification();
	const confirm = useConfirm();
	const [status, setStatus] = useState(initialStatus);
	const [role, setRole] = useState(initialRole);
	const [counted, setCounted] = useState({
		from: served,
		count: served.memberCount,
	});
	const [busy, setBusy] = useState(false);
	const [needsEmail, setNeedsEmail] = useState("");

	// A new copy from the server has counted again.
	if (counted.from !== served) {
		setCounted({ from: served, count: served.memberCount });
	}

	/** What happens here shows at once, ahead of the next copy. */
	const countBy = (change: number) =>
		setCounted((before) => ({
			...before,
			count: Math.max(0, before.count + change),
		}));

	// Asked on arrival, as the server's page may be an older copy, and with
	// each new copy, as another leader may have changed it.
	useEffect(() => {
		if (!signedIn) return undefined;
		let cancelled = false;
		communityService
			.myStatus(slug)
			.then((answer) => {
				if (cancelled) return;
				setStatus(answer.status);
				setRole(answer.role);
			})
			.catch(() => undefined);
		return () => {
			cancelled = true;
		};
	}, [signedIn, slug, served]);

	async function onJoin() {
		if (!signedIn || busy) return;
		setBusy(true);
		try {
			const result = await communityService.requestJoin(slug);
			setStatus(result.status);
			setNeedsEmail("");
		} catch (err) {
			// 403: the e-mail is not confirmed yet. The words stay on the page,
			// with the way to confirm it.
			if (statusOf(err) === 403) {
				setNeedsEmail((err as Error).message);
			} else {
				handleNotification("error", "Não foi possível enviar o pedido.");
			}
		} finally {
			setBusy(false);
		}
	}

	async function onCancel() {
		if (!signedIn || busy) return;
		setBusy(true);
		const wasApproved = status === "approved";
		setStatus("none");
		if (wasApproved) countBy(-1);
		try {
			await communityService.cancelOrLeave(slug);
			if (wasApproved) onLeft();
		} catch {
			setStatus(wasApproved ? "approved" : "pending");
			if (wasApproved) countBy(1);
			handleNotification("error", "Não foi possível concluir a ação.");
		} finally {
			setBusy(false);
		}
	}

	async function onLeave() {
		const ok = await confirm({
			title: "Sair do grupo?",
			description:
				"Seus comentários deixam de aparecer nas notas do grupo. Você pode continuar lendo com ele.",
			confirmLabel: "Sair do grupo",
			variant: "danger",
		});
		if (ok) await onCancel();
	}

	return {
		status,
		role,
		memberCount: counted.count,
		busy,
		needsEmail,
		onJoin,
		onCancel,
		onLeave,
		/** Someone's request was approved. */
		countOneMore: () => countBy(1),
		/** Someone was taken out. */
		countOneLess: () => countBy(-1),
	};
}
