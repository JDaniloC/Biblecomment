import { describe, expect, it } from "vitest";
import {
	citationExcerpt,
	citedVerses,
	commentReferences,
	crossingChapters,
	verseKey,
} from "./citations";

// Invented sentences: nothing here comes from a real comment.
const LAST_VERSES = new Map([["gn 1", 31]]);

/** The verses a comment written on Gn 1:1 cites, as "gn 1:2". */
const cited = (text: string, lastVerses = LAST_VERSES) => [
	...citedVerses(commentReferences(text, "Gn 1:1"), lastVerses).keys(),
];

const verses = (chapter: number, from: number, to: number) =>
	Array.from({ length: to - from + 1 }, (_, i) =>
		verseKey("gn", chapter, from + i),
	);

describe("citedVerses", () => {
	it.each([
		["a verse with its book", "Compare com Gn 1:2 hoje.", verses(1, 2, 2)],
		[
			"a verse marker of the own chapter",
			"O v. 2 completa a frase.",
			verses(1, 2, 2),
		],
		["a range of ten verses", "Leia Gn 1:1-10 com calma.", verses(1, 1, 10)],
		["a range of eleven verses", "Leia Gn 1:1-11 com calma.", []],
		["a whole chapter", "Leia Gn 1 com calma.", []],
		["a range of chapters", "Veja os caps. 1-2 depois.", []],
		["a chapter range ending in a verse", "Leia Gn 1-2:3 com calma.", []],
		[
			"a range into the next chapter",
			"Leia Gn 1:31-2:3 com calma.",
			[...verses(1, 31, 31), ...verses(2, 1, 3)],
		],
		[
			"a list of verses",
			"Veja Gn 1:2, 4 e 6 depois.",
			[verseKey("gn", 1, 2), verseKey("gn", 1, 4), verseKey("gn", 1, 6)],
		],
		[
			"a verse and the following ones",
			"Veja Gn 1:2ss depois.",
			verses(1, 2, 2),
		],
		["a range across two chapter ends", "Leia Gn 1:31-3:1 com calma.", []],
		["no reference at all", "Uma frase sem citação.", []],
	])("counts %s", (_, text, expected) => {
		expect(cited(text)).toEqual(expected);
	});

	it("counts nothing when a range into the next chapter holds eleven verses", () => {
		expect(cited("Leia Gn 1:28-2:7 com calma.")).toEqual([]);
	});

	it("counts nothing when the length of the first chapter is unknown", () => {
		expect(cited("Leia Gn 1:31-2:3 com calma.", new Map())).toEqual([]);
	});

	it("keeps the first reference that covers a verse", () => {
		const text = "Primeiro Gn 1:2 e, mais tarde, Gn 1:1-3.";
		const found = citedVerses(commentReferences(text, "Gn 1:1"), LAST_VERSES);
		const written = (key: string) => {
			const reference = found.get(key);
			return reference && text.slice(reference.start, reference.end);
		};

		expect(written("gn 1:2")).toBe("Gn 1:2");
		expect(written("gn 1:3")).toBe("Gn 1:1-3");
	});
});

describe("commentReferences", () => {
	// The same references CommentText links: "cap." inside a source is the work's.
	it("reads a reference inside a source only when it names its book", () => {
		expect(cited("Vi isto.\n[Fonte: Obra Inventada, v. 2]")).toEqual([]);
		expect(cited("Vi isto.\n[Fonte: Obra Inventada sobre Gn 1:2]")).toEqual([
			"gn 1:2",
		]);
	});

	it("without a known passage, reads only references that name the book", () => {
		const text = "O v. 3 retoma Gn 1:2.";

		expect(commentReferences(text, "").map((r) => r.verse)).toEqual([2]);
	});
});

describe("crossingChapters", () => {
	it("names only the chapters whose length a range needs", () => {
		const references = commentReferences(
			"Leia Gn 1:31-2:3, depois Gn 3:1 e Gn 4:1-6:2.",
			"Gn 1:1",
		);

		expect(crossingChapters(references)).toEqual([
			{ abbrev: "gn", chapter: 1 },
		]);
	});
});

describe("citationExcerpt", () => {
	const excerptOf = (text: string, written = "Gn 1:2") => {
		const start = text.indexOf(written);
		return citationExcerpt(text, start, start + written.length);
	};

	it("leaves a short text as written", () => {
		expect(excerptOf("Como vimos em Gn 1:2, a terra era nova.")).toEqual({
			before: "Como vimos em ",
			match: "Gn 1:2",
			after: ", a terra era nova.",
		});
	});

	it("cuts both sides between words and says so", () => {
		const words = (word: string) =>
			Array.from({ length: 30 }, () => word).join(" ");
		const { before, match, after } = excerptOf(
			`${words("antes")} Gn 1:2 ${words("depois")}`,
		);

		expect(match).toBe("Gn 1:2");
		expect(before).toMatch(/^…(antes )+$/u);
		expect(after).toMatch(/^( depois)+…$/u);
		// At most 80 characters of the text on each side, plus the ellipsis.
		expect(before.length).toBeLessThanOrEqual(81);
		expect(after.length).toBeLessThanOrEqual(81);
	});

	it("keeps a word that the cut does not break", () => {
		// Exactly 80 characters, and the cut falls right after a space.
		const kept = `${"a".repeat(79)} `;

		expect(excerptOf(`x ${kept}Gn 1:2`).before).toBe(`…${kept}`);
	});

	it("keeps the whole slice of a side without spaces", () => {
		const { before, after } = excerptOf(
			`${"a".repeat(100)}(Gn 1:2)${"b".repeat(100)}`,
		);

		expect(before).toBe(`…${"a".repeat(79)}(`);
		expect(after).toBe(`)${"b".repeat(79)}…`);
	});

	it("keeps the spaces around the reference when only a long word is cut", () => {
		const { before, after } = excerptOf(
			`${"a".repeat(100)} Gn 1:2 ${"b".repeat(100)}`,
		);

		expect(before).toBe("… ");
		expect(after).toBe(" …");
	});

	it("puts line breaks and runs of spaces on one line", () => {
		expect(excerptOf("\n  Primeiro.\n\nVeja   Gn 1:2\ne siga.  \n")).toEqual({
			before: "Primeiro. Veja ",
			match: "Gn 1:2",
			after: " e siga.",
		});
	});

	it("marks the reference as it was written", () => {
		expect(
			excerptOf("A abertura (vv. 1-3) prepara o resto.", "vv. 1-3").match,
		).toBe("vv. 1-3");
	});
});
