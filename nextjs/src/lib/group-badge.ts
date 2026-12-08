/**
 * The mark a group has without anyone sending a picture: its initials on one of
 * four deep colours, all of which hold white text.
 */
export const GROUP_COLORS = ["#0f6f68", "#5b32b4", "#a81d47", "#0b5fab"];

/** Words that join a name and do not stand for it. */
const SMALL_WORDS = new Set(["de", "da", "do", "das", "dos", "e", "que"]);

const LETTER_OR_NUMBER = /[\p{L}\p{N}]/u;

/** First letters of the first two words that carry the name. */
export function groupInitials(name: string): string {
	const words = name.split(/\s+/).filter((word) => LETTER_OR_NUMBER.test(word));
	const carrying = words.filter(
		(word) => !SMALL_WORDS.has(word.toLocaleLowerCase("pt-BR")),
	);
	return (carrying.length > 0 ? carrying : words)
		.slice(0, 2)
		.map((word) => LETTER_OR_NUMBER.exec(word)?.[0] ?? "")
		.join("")
		.toLocaleUpperCase("pt-BR");
}

/** The same key always gets the same colour. */
export function groupColor(key: string): string {
	let hash = 0;
	for (const char of key) {
		hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 1_000_003;
	}
	return GROUP_COLORS[hash % GROUP_COLORS.length];
}
