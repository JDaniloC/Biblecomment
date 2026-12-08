"use client";

import { useEffect, useRef, useState } from "react";
import { useNotification } from "@/contexts/NotificationContext";
import { communityService } from "@/services/communities";

export type Person = Awaited<
	ReturnType<typeof communityService.listMembers>
>[number];

/**
 * Who takes part in a group, asked for only for who may see them, and the
 * creator's way of choosing who helps to lead.
 */
export function usePeople(slug: string, visible: boolean) {
	const { handleNotification } = useNotification();
	const [people, setPeople] = useState<Person[]>([]);
	// True from the start: an empty list must not read as nobody.
	const [loading, setLoading] = useState(true);
	// The latest list asked for did not come.
	const [failed, setFailed] = useState(false);
	const [saving, setSaving] = useState(false);
	const [version, setVersion] = useState(0);
	// A list asked for before a role was chosen would take the choice back.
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
	}, [visible, slug, version]);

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

	return { people, loading, failed, saving, toggleModerator, refresh };
}
