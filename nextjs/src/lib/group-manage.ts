/**
 * Who gets what in "Gerenciar" of a group. The server decides what is allowed
 * (see `CommunityUseCases`); these rules say what the screen offers.
 */

export type ManageSection = "pedidos" | "pessoas" | "dados";

const SECTIONS: ManageSection[] = ["pedidos", "pessoas", "dados"];

interface Standing {
	isCreator: boolean;
	/** An approved participant who helps to lead. */
	helps: boolean;
	siteModerator: boolean;
}

/** In the order the screen shows them; empty for who has no "Gerenciar". */
export function manageSections({
	isCreator,
	helps,
	siteModerator,
}: Standing): ManageSection[] {
	const leads = isCreator || helps;
	const allowed = {
		pedidos: leads,
		pessoas: leads || siteModerator,
		dados: isCreator || siteModerator,
	};
	return SECTIONS.filter((section) => allowed[section]);
}

/**
 * The section `?gerenciar=` asks for. One the viewer does not have gives their
 * first; anything else, none.
 */
export function sectionAsked(
	asked: string | null,
	sections: ManageSection[],
): ManageSection | null {
	if (!SECTIONS.some((section) => section === asked)) return null;
	return sections.find((section) => section === asked) ?? sections[0] ?? null;
}

/** Whether the screen offers the viewer to take this person out of the group. */
export function canRemove(
	viewer: Standing & { username: string },
	person: { username: string | null; isCreator: boolean; role: string },
): boolean {
	// Leaving is done with "Sair do grupo".
	if (person.isCreator || person.username === viewer.username) return false;
	if (viewer.isCreator || viewer.siteModerator) return true;
	return viewer.helps && person.role !== "moderator";
}
