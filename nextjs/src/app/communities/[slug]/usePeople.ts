"use client";

import { useEffect, useRef, useState } from "react";
import { useConfirm } from "@/contexts/ConfirmContext";
import { useNotification } from "@/contexts/NotificationContext";
import { communityService } from "@/services/communities";
import { statusOf } from "./request-errors";

export type Person = Awaited<
	ReturnType<typeof communityService.listMembers>
>[number];

/**
 * Who takes part in a group, asked for only for who may see them, and the
 * leaders' ways of changing it: the creator chooses who helps to lead, and a
 * person can be taken out. Asked again with every copy of the page the server
 * sends (`served`).
 */
export function usePeople(slug: string, visible: boolean, served: unknown) {
	const { handleNotification } = useNotification();
	const confirm = useConfirm();
	const [people, setPeople] = useState<Person[]>([]);
	// True from the start: an empty list must not read as nobody.
	const [loading, setLoading] = useState(true);
	// The latest list asked for did not come.
	const [failed, setFailed] = useState(false);
	const [saving, setSaving] = useState(false);
	const [version, setVersion] = useState(0);
	// A list asked for before a choice was made would take the choice back.
	const choicesRef = useRef(0);

	useEffect(() => {
		if (!visible) return undefined;
		let cancelled = false;
		const choices = choicesRef.current;
		communityService
			.listMembers(slug)
			.then((list) => {
				if (cancelled || choices !== choicesRef.current) return;
				setPeople(list);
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
	}, [visible, slug, version, served]);

	const refresh = () => setVersion((before) => before + 1);

	const setRole = (userId: string, role: Person["role"]) =>
		setPeople((before) =>
			before.map((person) =>
				person.userId === userId ? { ...person, role } : person,
			),
		);

	/** Shows the new role at once, and takes it back if it is not saved. */
	async function toggleModerator({ userId, role }: Person) {
		if (saving) return;
		setSaving(true);
		choicesRef.current += 1;
		const helps = role === "moderator";
		setRole(userId, helps ? "member" : "moderator");
		try {
			await communityService.setModerator(slug, userId, !helps);
		} catch {
			setRole(userId, role);
			handleNotification(
				"error",
				"Não foi possível atualizar o papel desse membro.",
			);
		} finally {
			setSaving(false);
			// Brings in whatever a list set aside above had to say.
			refresh();
		}
	}

	/**
	 * Takes a person out of the group, after asking. `onGone` is called once they
	 * are out of it, with `counted` false for who had already left.
	 */
	async function remove(
		{ userId, username }: Person,
		onGone: (counted: boolean) => void,
	) {
		if (saving) return;
		const ok = await confirm({
			title: `Retirar ${username ?? "esta pessoa"} do grupo?`,
			description:
				"Os comentários dessa pessoa deixam de aparecer nas notas do grupo, e o grupo sai da lista dela. Ela pode pedir para participar de novo.",
			confirmLabel: "Retirar do grupo",
			variant: "danger",
		});
		if (!ok) return;
		setSaving(true);
		choicesRef.current += 1;
		const drop = () =>
			setPeople((before) =>
				before.filter((person) => person.userId !== userId),
			);
		try {
			await communityService.removeMember(slug, userId);
			drop();
			onGone(true);
			handleNotification(
				"success",
				`${username ?? "Essa pessoa"} não participa mais do grupo.`,
			);
		} catch (err) {
			if (statusOf(err) === 404) {
				drop();
				onGone(false);
				handleNotification("info", "Essa pessoa já não participa do grupo.");
			} else {
				handleNotification(
					"error",
					"Não foi possível retirar essa pessoa do grupo.",
				);
			}
		} finally {
			setSaving(false);
			refresh();
		}
	}

	return {
		people,
		loading,
		failed,
		saving,
		toggleModerator,
		remove,
		refresh,
	};
}
