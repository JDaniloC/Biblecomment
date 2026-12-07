export function getIconPath(tag: string): string {
	switch (tag) {
		case "heart":
			return "/assets/heart.svg";
		case "warning":
			return "/assets/warning.svg";
		case "chat":
			return "/assets/chat.svg";
		case "devocional":
			return "/assets/hand.svg";
		case "inspirado":
			return "/assets/pen.svg";
		case "pessoal":
			return "/assets/person.svg";
		default:
			return "/assets/book.svg";
	}
}

/** Takes the ISO string of an API response or the Date of a server action. */
export function dateFormat(date: string | Date): string {
	if (!date) return "";
	const DATE_LENGTH = 10;
	const iso = typeof date === "string" ? date : date.toISOString();
	const part = iso.slice(0, DATE_LENGTH);
	const [year, month, day] = part.split("-");
	return `${day}/${month}/${year}`;
}
