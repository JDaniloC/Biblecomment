"use client";

import { Button } from "@/components/Button";
import { firstPressOnly } from "@/lib/first-press";
import { canRemove } from "@/lib/group-manage";
import {
	FilteredList,
	ManageCard,
	ROW,
	SMALL,
	useKeyboardReturn,
} from "./manage-parts";
import { PersonName, roleLabel } from "./PersonName";
import type { Person, usePeople } from "./usePeople";

/**
 * The people of a group, with what the viewer may do about each: the creator
 * chooses who helps to lead, and leaders take people out.
 */
export function GroupManagePeople({
	members,
	viewer,
}: {
	members: ReturnType<typeof usePeople>;
	viewer: Parameters<typeof canRemove>[0];
}) {
	const keep = useKeyboardReturn(members.saving, "pessoas");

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
						onClick={firstPressOnly((press) => {
							keep(press);
							members.toggleModerator(person);
						})}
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
						onClick={(press) => {
							keep(press);
							members.remove(person);
						}}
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
