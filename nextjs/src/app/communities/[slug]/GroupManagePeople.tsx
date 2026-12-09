"use client";

import { Button } from "@/components/Button";
import { canRemove } from "@/lib/group-manage";
import { FilteredList, ManageCard, ROW, SMALL } from "./manage-parts";
import { PersonName, roleLabel } from "./PersonName";
import { sectionId } from "./useManage";
import type { Person, usePeople } from "./usePeople";

/**
 * The people of a group, with what the viewer may do about each: the creator
 * chooses who helps to lead, and leaders take people out.
 */
export function GroupManagePeople({
	members,
	viewer,
	onRemoved,
}: {
	members: ReturnType<typeof usePeople>;
	viewer: Parameters<typeof canRemove>[0];
	/** `counted` is false for who had already left. */
	onRemoved: (counted: boolean) => void;
}) {
	const remove = (person: Person) =>
		members.remove(person, (counted) => {
			// The button goes with the row, so the keyboard stays in the section.
			document
				.getElementById(sectionId("pessoas"))
				?.focus({ preventScroll: true });
			onRemoved(counted);
		});

	const actions = (person: Person) => {
		const chooses = viewer.isCreator && !person.isCreator;
		const removes = canRemove(viewer, person);
		if (!chooses && !removes) return null;
		return (
			// Stays at the right edge when it needs a line of its own.
			<div className="ml-auto flex flex-wrap justify-end gap-2">
				{chooses && (
					<Button
						type="button"
						onClick={() => members.toggleModerator(person)}
						disabled={members.saving}
						data-testid={`toggle-mod-${person.userId}`}
						variant="secondary-accent"
						size="sm"
						className={`border transition ${SMALL}`}
					>
						{person.role === "moderator"
							? "Tirar da liderança"
							: "Convidar para ajudar a liderar"}
					</Button>
				)}
				{removes && (
					<Button
						type="button"
						onClick={() => remove(person)}
						disabled={members.saving}
						data-testid={`remove-member-${person.userId}`}
						variant="subtle-danger"
						size="sm"
						className={`border transition ${SMALL}`}
					>
						Retirar do grupo
					</Button>
				)}
			</div>
		);
	};

	return (
		<ManageCard
			section="pessoas"
			testId="community-manage-people"
			title="Pessoas"
		>
			<FilteredList
				rows={members.people}
				label="Filtrar pessoas"
				testId="community-members-filter"
				empty={
					members.loading ? "Carregando…" : "Não foi possível carregar a lista."
				}
			>
				{(person) => (
					<li key={person.userId} className={ROW}>
						<span className="flex items-center gap-2.5 min-w-0">
							<PersonName
								username={person.username}
								verified={person.emailVerified}
							/>
							<span className="shrink-0 text-xs text-muted">
								{roleLabel(person)}
							</span>
						</span>
						{actions(person)}
					</li>
				)}
			</FilteredList>
		</ManageCard>
	);
}
