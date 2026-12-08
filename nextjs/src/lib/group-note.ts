/** How the notes of a group, and its latest comment, are written on screen. */
import { formatRelativeDate } from "@/lib/relative-date";

// One zone, so that the server's page and the browser write the same date.
const DAY_IN_SAO_PAULO = new Intl.DateTimeFormat("pt-BR", {
	timeZone: "America/Sao_Paulo",
	day: "2-digit",
	month: "2-digit",
	year: "numeric",
});

/** "29/11", with the year when it is not this one. */
export function noteDate(iso: string | null, now = Date.now()): string {
	const time = new Date(iso ?? "").getTime();
	if (Number.isNaN(time)) return "";
	const [day, month, year] = DAY_IN_SAO_PAULO.format(time).split("/");
	const thisYear = DAY_IN_SAO_PAULO.format(now).split("/")[2];
	return year === thisYear ? `${day}/${month}` : `${day}/${month}/${year}`;
}

/**
 * The stored reference. A comment about a whole chapter is stored under one of
 * its verses, so it is written as the chapter.
 */
export function noteReference({
	bookReference,
	onTitle,
}: {
	bookReference: string;
	onTitle?: boolean;
}): string {
	if (!onTitle) return bookReference;
	return `${bookReference.replace(/\s*:.*$/, "")} (capítulo)`;
}

/** "há 2 dias", or "em 15/09/2026" once it is over a month old. */
export function lastCommentWhen(iso: string, now = Date.now()): string {
	const when = formatRelativeDate(iso, now);
	// A date is written for the same zone as the one on the note's card.
	return /^\d/.test(when)
		? `em ${DAY_IN_SAO_PAULO.format(new Date(iso))}`
		: when;
}
