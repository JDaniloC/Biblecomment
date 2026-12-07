/**
 * What the print page of a chapter (/verses/:abbrev/:number/imprimir) shows,
 * and the small decisions around printing it.
 */
import type { Comment } from "@/domain/entities/Comment";
import type { Verse } from "@/domain/entities/Verse";
import { SITE_DOMAIN } from "@/lib/brand";
import { partitionByApproved } from "@/lib/community-prioritization";

export function printHref(
	abbrev: string,
	chapter: number,
	community?: string | null,
	all?: boolean,
): string {
	const path = `/verses/${abbrev}/${chapter}/imprimir`;
	if (!community) return path;
	return `${path}?comunidade=${encodeURIComponent(community)}${all ? "&todos=1" : ""}`;
}

export function isPrintPath(pathname: string | null): boolean {
	return /^\/verses\/[^/]+\/[^/]+\/imprimir\/?$/.test(pathname ?? "");
}

/** As a CSS string, which also cannot end the <style> element it is in. */
const cssString = (value: string) =>
	`"${value.replace(/["\\<\n\r\f]/g, (char) => `\\${char.charCodeAt(0).toString(16)} `)}"`;

/**
 * The margins of the paper and, where the browser draws margin boxes (Chrome and
 * Edge), a running footer with page numbers; others skip the boxes. Not in
 * globals.css: it names the chapter, and must not follow to other pages.
 */
export function printPageCss(chapterName: string): string {
	const running = cssString(`Comentários de ${chapterName} em ${SITE_DOMAIN}`);
	const typeface = `font-family: var(--font-inter), system-ui, sans-serif;
		font-size: 8pt;`;
	return `@page {
	margin: 15mm 20mm 18mm;
	@bottom-left {
		content: ${running};
		${typeface}
		color: var(--color-muted);
	}
	@bottom-right {
		content: "Página " counter(page) " de " counter(pages);
		white-space: nowrap;
		${typeface}
		font-weight: 600;
		color: var(--color-logo-navy);
	}
}`;
}

// Android WebViews and in-app browsers: window.print() does nothing there.
const CANNOT_PRINT = /; wv\)|BiblecommentApp|FBAN|FBAV|FB_IAB|Instagram/;

export function canPrintHere(userAgent: string): boolean {
	return !CANNOT_PRINT.test(userAgent);
}

/** dd/mm/aaaa. The server runs in UTC, the readers do not. */
export function printDate(date: Date): string {
	return date.toLocaleDateString("pt-BR", {
		day: "2-digit",
		month: "2-digit",
		year: "numeric",
		timeZone: "America/Sao_Paulo",
	});
}

export interface PrintableChapter {
	overview: Comment[];
	verses: { verse: Verse; comments: Comment[] }[];
	total: number;
}

/**
 * The chapter overview first, then each commented verse in order. Comments keep
 * the order they came in; with a community, its members' ones come first, or
 * alone.
 */
export function buildPrintableChapter(
	verses: Verse[],
	comments: Comment[],
	community: { members: ReadonlySet<string>; onlyMembers: boolean } | null,
): PrintableChapter {
	let selected = comments;
	if (community) {
		const { prioritized, others } = partitionByApproved(
			comments,
			community.members,
		);
		selected = community.onlyMembers
			? prioritized
			: [...prioritized, ...others];
	}

	// Overview comments are stored on verse 1, so verses must skip them.
	const overview = selected.filter((c) => c.onTitle);
	const groups = [...verses]
		.sort((a, b) => a.verseNumber - b.verseNumber)
		.map((verse) => ({
			verse,
			comments: selected.filter((c) => !c.onTitle && c.verseId === verse._id),
		}))
		.filter((group) => group.comments.length > 0);

	const total = groups.reduce(
		(sum, group) => sum + group.comments.length,
		overview.length,
	);
	return { overview, verses: groups, total };
}
