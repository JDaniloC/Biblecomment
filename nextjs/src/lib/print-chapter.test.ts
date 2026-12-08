import { describe, expect, it } from "vitest";
import type { Comment } from "@/domain/entities/Comment";
import type { Verse } from "@/domain/entities/Verse";
import {
	buildPrintableChapter,
	canPrintHere,
	isPrintPath,
	printDate,
	printHref,
	printPageCss,
} from "./print-chapter";

// Invented data: nothing here comes from a real comment.
const verse = (verseNumber: number): Verse => ({
	_id: `v${verseNumber}`,
	abbrev: "gn",
	chapter: 1,
	verseNumber,
	text: `Versículo de teste ${verseNumber}.`,
});

const comment = (
	id: string,
	verseNumber: number,
	username: string,
	onTitle = false,
): Comment => ({
	_id: id,
	verseId: `v${verseNumber}`,
	username,
	onTitle,
	bookReference: `Gn 1:${verseNumber}`,
	text: `Nota de teste ${id}.`,
	tags: [],
});

const ids = (comments: Comment[]) => comments.map((c) => c._id);

const outline = (chapter: ReturnType<typeof buildPrintableChapter>) => ({
	overview: ids(chapter.overview),
	verses: chapter.verses.map((group) => [
		group.verse.verseNumber,
		ids(group.comments),
	]),
	total: chapter.total,
});

describe("buildPrintableChapter", () => {
	// Out of verse order on purpose: verses and comments arrive as stored.
	const VERSES = [verse(3), verse(1), verse(2)];
	// Newest first, as the repository returns them.
	const COMMENTS = [
		comment("third", 3, "bob"),
		comment("overview-new", 1, "bob", true),
		comment("first-new", 1, "bob"),
		comment("first-old", 1, "alice"),
		comment("overview-old", 1, "alice", true),
	];

	it("groups by verse in verse order and leaves uncommented verses out", () => {
		expect(outline(buildPrintableChapter(VERSES, COMMENTS, null))).toEqual({
			overview: ["overview-new", "overview-old"],
			verses: [
				[1, ["first-new", "first-old"]],
				[3, ["third"]],
			],
			total: 5,
		});
	});

	it("never repeats an overview comment under verse 1, where it is stored", () => {
		const only = [comment("overview", 1, "alice", true)];

		expect(outline(buildPrintableChapter(VERSES, only, null))).toEqual({
			overview: ["overview"],
			verses: [],
			total: 1,
		});
	});

	it("keeps only the members' comments, overview included", () => {
		const chapter = buildPrintableChapter(VERSES, COMMENTS, {
			members: new Set(["alice"]),
			onlyMembers: true,
		});

		expect(outline(chapter)).toEqual({
			overview: ["overview-old"],
			verses: [[1, ["first-old"]]],
			total: 2,
		});
	});

	it("puts members first inside each group when everything is asked for", () => {
		const chapter = buildPrintableChapter(VERSES, COMMENTS, {
			members: new Set(["alice"]),
			onlyMembers: false,
		});

		expect(outline(chapter)).toEqual({
			overview: ["overview-old", "overview-new"],
			verses: [
				[1, ["first-old", "first-new"]],
				[3, ["third"]],
			],
			total: 5,
		});
	});

	it("has nothing to print for a community with no approved members", () => {
		const chapter = buildPrintableChapter(VERSES, COMMENTS, {
			members: new Set(),
			onlyMembers: true,
		});

		expect(outline(chapter)).toEqual({ overview: [], verses: [], total: 0 });
	});
});

describe("printHref", () => {
	it("points at the print page of the chapter", () => {
		expect(printHref("gn", 1)).toBe("/verses/gn/1/imprimir");
		expect(printHref("gn", 1, null)).toBe("/verses/gn/1/imprimir");
	});

	it("carries the community, and whether everything was asked for", () => {
		expect(printHref("gn", 1, "reformados")).toBe(
			"/verses/gn/1/imprimir?comunidade=reformados",
		);
		expect(printHref("gn", 1, "reformados", true)).toBe(
			"/verses/gn/1/imprimir?comunidade=reformados&todos=1",
		);
	});

	// The slug of the chapter button comes from localStorage.
	it("does not let a stored value add parameters", () => {
		expect(printHref("gn", 1, "a&todos=1")).toBe(
			"/verses/gn/1/imprimir?comunidade=a%26todos%3D1",
		);
	});
});

describe("isPrintPath", () => {
	it.each(["/verses/gn/1/imprimir", "/verses/1cr/29/imprimir/"])(
		"recognises %s",
		(pathname) => {
			expect(isPrintPath(pathname)).toBe(true);
		},
	);

	it.each([
		"/verses/gn/1",
		"/verses/gn/imprimir",
		"/imprimir",
		"/verses/gn/1/imprimir/outra",
		null,
	])("rejects %s", (pathname) => {
		expect(isPrintPath(pathname)).toBe(false);
	});
});

describe("canPrintHere", () => {
	const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8";
	const CHROME_MOBILE =
		"AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";
	const IPHONE =
		"Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";

	it.each([
		["an Android WebView", `${ANDROID}; wv) ${CHROME_MOBILE}`],
		["the app shell", `${ANDROID}) ${CHROME_MOBILE} BiblecommentApp/0.1.0`],
		["Instagram", `${IPHONE} Mobile/15E148 Instagram 330.0.0`],
		["Facebook on iOS", `${IPHONE} Mobile/15E148 [FBAN/FBIOS;FBAV/470.0]`],
		["Facebook on Android", `${ANDROID}) ${CHROME_MOBILE} [FB_IAB/FB4A]`],
	])("says no inside %s", (_, userAgent) => {
		expect(canPrintHere(userAgent)).toBe(false);
	});

	it.each([
		[
			"desktop Chrome",
			"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
		],
		["Android Chrome", `${ANDROID}) ${CHROME_MOBILE}`],
		["iPhone Safari", `${IPHONE} Version/17.5 Mobile/15E148 Safari/604.1`],
	])("says yes in %s", (_, userAgent) => {
		expect(canPrintHere(userAgent)).toBe(true);
	});
});

describe("printDate", () => {
	it("writes dd/mm/aaaa in São Paulo time, not the server's", () => {
		expect(printDate(new Date("2026-03-01T02:00:00Z"))).toBe("28/02/2026");
		expect(printDate(new Date("2026-03-05T15:00:00Z"))).toBe("05/03/2026");
	});
});

describe("printPageCss", () => {
	// The name goes into a CSS string inside a <style> element.
	it("keeps a chapter name inside its string and its <style>", () => {
		const css = printPageCss('A"B\\C</style>\nD 1');

		expect(css).toContain(
			'content: "Comentários de A\\22 B\\5c C\\3c /style>\\a D 1 em biblecomment.com.br";',
		);
		expect(css).not.toContain("</style");
	});

	// On narrow paper the count would otherwise break before the total.
	it("keeps the page count on one line", () => {
		expect(printPageCss("Gênesis 1")).toMatch(
			/@bottom-right \{[^}]*white-space: nowrap;/,
		);
	});
});
