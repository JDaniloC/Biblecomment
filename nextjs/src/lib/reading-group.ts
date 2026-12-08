/**
 * The group a reader chose to read with, as the comment routes describe it,
 * and what the screens do with that answer.
 */
export interface ReadingGroup {
	slug: string;
	name: string;
	/** On the viewer's list. Null for a visitor, who has no list. */
	following: boolean | null;
	/** The viewer's own comments are among the group's notes. */
	viewerIsMember: boolean;
}

/** The group's comments and the rest, each side in the order it came. */
export function splitByGroup<T extends { fromGroup?: boolean }>(
	list: T[],
): { group: T[]; others: T[] } {
	return {
		group: list.filter((row) => row.fromGroup),
		others: list.filter((row) => !row.fromGroup),
	};
}

/**
 * What an answer says about the stored choice. `requested` is the group the
 * answer is about, `current` the one chosen now. A group that does not exist,
 * or that is no longer on the reader's list, stops applying.
 */
export function judgeGroup(
	requested: string | null,
	current: string | null,
	group: ReadingGroup | null | undefined,
): "ignore" | "clear" | "keep" {
	if (!requested || requested !== current || group === undefined) {
		return "ignore";
	}
	return group === null || group.following === false ? "clear" : "keep";
}
