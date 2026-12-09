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
	slug,
	signedIn,
	initialStatus,
	initialRole,
	initialCount,
}: {
	slug: string;
	signedIn: boolean;
	initialStatus: Status;
	initialRole: Role;
	initialCount: number;
}) {
	const { handleNotification } = useNotification();
	const confirm = useConfirm();
	const [status, setStatus] = useState(initialStatus);
	const [role, setRole] = useState(initialRole);
	const [memberCount, setMemberCount] = useState(initialCount);
	const [busy, setBusy] = useState(false);
	const [needsEmail, setNeedsEmail] = useState("");

	// Asked again on arrival: the server's page may be an older copy.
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
	}, [signedIn, slug]);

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
		if (wasApproved) setMemberCount((count) => Math.max(0, count - 1));
		try {
			await communityService.cancelOrLeave(slug);
		} catch {
			setStatus(wasApproved ? "approved" : "pending");
			if (wasApproved) setMemberCount((count) => count + 1);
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
		memberCount,
		busy,
		needsEmail,
		onJoin,
		onCancel,
		onLeave,
		/** Someone's request was approved. */
		countOneMore: () => setMemberCount((count) => count + 1),
	};
}
