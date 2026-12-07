import { describe, expect, it } from "vitest";
import {
	COMMENT_MAX_LENGTH,
	COMMENT_MIN_LENGTH,
	COMMENT_TOO_LONG_MESSAGE,
	MAX_EXEMPT_LENGTH,
	MAX_SOURCE_LENGTH,
	clipSources,
	commentLength,
	countedLength,
	findSourceMarkers,
	hasSources,
	insertSource,
	layoutSources,
	stripSources,
	wordsOf,
	type SourceNode,
} from "./comment-sources";

// Invented sentences: nothing here comes from a real comment.

/** The markers found, as written. */
const found = (text: string) =>
	findSourceMarkers(text).map((m) => text.slice(m.start, m.end));

/** The tree on one line: t"…" shown, h"…" hidden, then blocks and sources. */
function show(text: string, nodes: SourceNode[] = layoutSources(text)): string {
	return nodes
		.map((node) => {
			if (!("children" in node)) {
				const written = JSON.stringify(text.slice(node.start, node.end));
				return `${node.type === "hidden" ? "h" : "t"}${written}`;
			}
			const name =
				node.type === "source" ? `source:${node.placement}` : "block";
			return `${name}{${show(text, node.children)}}`;
		})
		.join(" ");
}

const placements = (text: string) =>
	[...show(text).matchAll(/source:(attached|line|inline)/g)].map((m) => m[1]);

const hasBar = (text: string) => show(text).includes("block{");

/** A marker of exactly `length` characters between "[Fonte:" and "]". */
const sized = (length: number) => `[Fonte: ${"a".repeat(length - 1)}]`;

it("keeps the limits of the issue", () => {
	expect([COMMENT_MIN_LENGTH, COMMENT_MAX_LENGTH]).toEqual([200, 1000]);
	expect([MAX_SOURCE_LENGTH, MAX_EXEMPT_LENGTH]).toEqual([300, 600]);
	expect(COMMENT_TOO_LONG_MESSAGE).toBe(
		"O comentário passou de 1000 caracteres (as fontes não contam).",
	);
});

describe("findSourceMarkers", () => {
	it("gives the marker and its trimmed body as offsets", () => {
		const text = "Antes [Fonte:  Ana Reis, p. 3 \t] depois";
		const [marker] = findSourceMarkers(text);

		expect(text.slice(marker.start, marker.end)).toBe(
			"[Fonte:  Ana Reis, p. 3 \t]",
		);
		expect(text.slice(marker.bodyStart, marker.bodyEnd)).toBe("Ana Reis, p. 3");
	});

	it("finds several markers, with or without the space", () => {
		expect(found("[Fonte:A] e [Fonte: B].")).toEqual([
			"[Fonte:A]",
			"[Fonte: B]",
		]);
		expect(hasSources("[Fonte:A]")).toBe(true);
		expect(hasSources("Sem marca nenhuma.")).toBe(false);
	});

	it("counts nested brackets, so an edition name stays inside", () => {
		expect(found("x [Fonte: Obra [Ed. Azul], p. 3] y")).toEqual([
			"[Fonte: Obra [Ed. Azul], p. 3]",
		]);
	});

	it.each([
		["one line break", "[Fonte: Título\nCanal]"],
		["one Windows line break", "[Fonte: Título\r\nCanal]"],
	])("accepts %s", (_, text) => {
		expect(found(text)).toEqual([text]);
	});

	it(`accepts ${MAX_SOURCE_LENGTH} characters and no more`, () => {
		expect(found(sized(300))).toHaveLength(1);
		expect(found(sized(301))).toHaveLength(0);
	});

	it.each([
		["empty", "[Fonte: ]"],
		["only invisible spaces", "[Fonte: \u00a0\u200b ]"],
		["no letter or digit", "[Fonte: ...]"],
		["not closed", "[Fonte: sem fim"],
		["a lowercase opening", "[fonte: Obra]"],
		["two line breaks", "[Fonte: Um\nDois\nTrês]"],
	])("treats a marker that is %s as ordinary text", (_, text) => {
		expect(found(text)).toEqual([]);
		expect(countedLength(text)).toBe(text.length);
		expect(layoutSources(text)).toEqual([
			{ type: "text", start: 0, end: text.length },
		]);
	});

	it("goes on after a broken marker, so a later one still works", () => {
		expect(found("[Fonte: ] [Fonte: Y]")).toEqual(["[Fonte: Y]"]);
		expect(found("[Fonte: sem fim [Fonte: Y]")).toEqual(["[Fonte: Y]"]);
	});

	it("does not let a body open another marker", () => {
		expect(found("[Fonte: fora [Fonte: dentro]]")).toEqual(["[Fonte: dentro]"]);
	});
});

describe("counting", () => {
	const MARKER = "[Fonte: Obra Inventada]";

	it("leaves the markers out", () => {
		expect(countedLength("Sem marca.")).toBe(10);
		expect(countedLength("a".repeat(1000) + MARKER)).toBe(1000);
		expect(countedLength(`${MARKER}b${MARKER}`)).toBe(1);
	});

	it(`never leaves out more than ${MAX_EXEMPT_LENGTH} characters`, () => {
		const three = sized(292).repeat(3);

		expect(countedLength(three)).toBe(three.length - 600);
	});

	it("asks for 200 characters as typed, markers included", () => {
		const text = "a".repeat(190) + MARKER;

		expect(commentLength("a".repeat(199))).toEqual({
			shown: 199,
			target: 200,
			tooShort: true,
			tooLong: false,
		});
		expect(commentLength(text)).toEqual({
			shown: 190,
			target: 1000,
			tooShort: false,
			tooLong: false,
		});
	});

	it("allows 1000 characters not counting the markers", () => {
		expect(commentLength("a".repeat(1000) + MARKER)).toMatchObject({
			shown: 1000,
			tooLong: false,
		});
		expect(commentLength("a".repeat(1001) + MARKER)).toMatchObject({
			shown: 1001,
			target: 1000,
			tooLong: true,
		});
	});
});

describe("a quoted passage before the source gets a bar", () => {
	const QUOTE = "Frase inventada para o teste.";

	it("puts the source under the quotation and hides the line break", () => {
		expect(show(`"${QUOTE}"\n[Fonte: Ana Reis, p. 3]`)).toBe(
			`block{t"\\"${QUOTE}\\"" h"\\n" source:attached{h"[Fonte: " t"Ana Reis, p. 3" h"]"}}`,
		);
	});

	it.each([
		["double quotes", `"${QUOTE}"`],
		["curly double quotes", `“${QUOTE}”`],
		["single quotes", `'${QUOTE}'`],
		["curly single quotes", `‘${QUOTE}’`],
	])("with %s", (_, quoted) => {
		expect(hasBar(`${quoted} [Fonte: X]`)).toBe(true);
	});

	it("does not take an apostrophe for the end of a quotation", () => {
		const text = "'Beba o copo d'água devagar.' [Fonte: X]";

		expect(
			show(text).startsWith("block{t\"'Beba o copo d'água devagar.'\""),
		).toBe(true);
		expect(hasBar("Um copo d'água d’agora [Fonte: X]")).toBe(false);
	});

	it("allows punctuation and one blank line between them", () => {
		expect(hasBar(`"${QUOTE}" - \n\n[Fonte: X]`)).toBe(true);
		expect(hasBar(`"${QUOTE}".\n\n\n[Fonte: X]`)).toBe(false);
	});

	it("shares one bar between sources that follow each other", () => {
		const text = `"${QUOTE}" [Fonte: A];\n[Fonte: B].`;

		expect(show(text).match(/block\{/g)).toHaveLength(1);
		expect(placements(text)).toEqual(["attached", "attached"]);
	});

	it("takes a quotation in the middle of a sentence from 80 characters on", () => {
		const quoting = (length: number) =>
			`Ele escreveu "${"a".repeat(length)}" [Fonte: X]`;

		expect(hasBar(quoting(79))).toBe(false);
		expect(placements(quoting(79))).toEqual(["line"]);
		expect(hasBar(quoting(80))).toBe(true);
	});

	it.each([
		["at the start of the text", `"${QUOTE}" [Fonte: X]`],
		["after a line break", `Antes\n"${QUOTE}" [Fonte: X]`],
		["after a colon", `Ele disse: "${QUOTE}" [Fonte: X]`],
		["after a full stop", `Antes. "${QUOTE}" [Fonte: X]`],
	])("takes a short quotation %s", (_, text) => {
		expect(hasBar(text)).toBe(true);
	});

	it.each(["(", "["])("not one that opens after %s", (opener) => {
		expect(hasBar(`Veja ${opener}"${"a".repeat(90)}" [Fonte: X]`)).toBe(false);
	});

	it("not when the sentence goes on after the source", () => {
		const text = `"${QUOTE}" [Fonte: X] e eu discordo.`;

		expect(hasBar(text)).toBe(false);
		expect(placements(text)).toEqual(["inline"]);
	});

	it("not for a source that is inside the quotation", () => {
		const text = '"Ouvir primeiro. [Fonte: Notas, 2]" Depois agir.';

		expect(hasBar(text)).toBe(false);
		expect(placements(text)).toEqual(["inline"]);
	});

	it("keeps a source inside the quotation inline, within the bar", () => {
		const text = '"Ouvir [Fonte: Notas] e depois agir." [Fonte: Y]';

		expect(placements(text)).toEqual(["inline", "attached"]);
	});
});

describe("a source without a quotation gets a band", () => {
	it("takes a whole line when the line ends with it", () => {
		expect(
			show("A cidade ficava num vale.\n[Fonte: Atlas Inventado]\n\nFim."),
		).toBe(
			't"A cidade ficava num vale." h"\\n" source:line{h"[Fonte: " t"Atlas Inventado" h"]"} h"\\n\\n" t"Fim."',
		);
	});

	it("stays in the sentence when the sentence goes on", () => {
		const text =
			"Como diz Rute Nunes em [Fonte: Recomeços, p. 4], a espera ensina.";

		expect(show(text)).toBe(
			't"Como diz Rute Nunes em " source:inline{h"[Fonte: " t"Recomeços, p. 4" h"]"} t", a espera ensina."',
		);
	});

	it("keeps a title and its channel together, with the full stop", () => {
		expect(show("[Fonte: Título inventado\nCanal Inventado].")).toBe(
			'source:line{h"[Fonte: " t"Título inventado\\nCanal Inventado" h"]" t"."}',
		);
	});

	it("keeps the indentation of the next line", () => {
		expect(show("[Fonte: X]\n  Recuado.")).toContain('h"\\n" t"  Recuado."');
	});
});

describe("layoutSources", () => {
	it("is one piece of text without a marker, and nothing for no text", () => {
		expect(show('"Aspas" sem fonte.\n\nFim.')).toBe(
			't"\\"Aspas\\" sem fonte.\\n\\nFim."',
		);
		expect(layoutSources("")).toEqual([]);
	});

	// The renderer may only hide the marker's syntax and layout whitespace.
	it("covers any text and hides none of the author's characters", () => {
		const HIDDEN =
			/^(?:\[Fonte:[ \t\r\n\u00a0\u200b]*|[ \t\r\n\u00a0\u200b]*\]|[ \t\r\n\u00a0\u200b]*)$/u;
		const pieces = [
			'"',
			'"',
			"“",
			"”",
			"'",
			"‘",
			"’",
			" ",
			" ",
			"\n",
			"\n",
			"\r\n",
			".",
			",",
			":",
			"(",
			")",
			"[",
			"]",
			"[...]",
			"[Fonte: ",
			"[fonte:",
			"A",
			"palavra",
			"d'agua",
			'"Frase curta."',
			"'Frase curta.'",
			"\n[Fonte: X]",
			" [Fonte: Y].\n",
			"[Fonte: Z]\n",
			"[Fonte: Titulo\nCanal]",
			"uma frase bem comprida que passa do limite de oitenta caracteres para virar bloco no meio",
			"—",
			"\u200b",
			"\u00a0",
		];
		let seed = 7;
		const random = (n: number) => {
			seed = (seed * 48271) % 2147483647;
			return seed % n;
		};
		const faults: string[] = [];
		let blocks = 0;

		const check = (
			text: string,
			nodes: SourceNode[],
			from: number,
			to: number,
		) => {
			let at = from;
			for (const node of nodes) {
				if (node.start !== at || node.end < node.start) faults.push(text);
				if (node.type === "block" || node.type === "source") {
					check(text, node.children, node.start, node.end);
				} else if (
					node.type === "hidden" &&
					!HIDDEN.test(text.slice(node.start, node.end))
				) {
					faults.push(text);
				}
				at = node.end;
			}
			if (at !== to) faults.push(text);
		};

		for (let run = 0; run < 5000; run += 1) {
			let text = "";
			for (let k = random(24); k >= 0; k -= 1)
				text += pieces[random(pieces.length)];
			const tree = layoutSources(text);
			check(text, tree, 0, text.length);
			blocks += tree.filter((node) => node.type === "block").length;
		}

		expect(faults).toEqual([]);
		expect(blocks, "the random input reaches the bar rules").toBeGreaterThan(
			100,
		);
	});
});

describe("stripSources and wordsOf", () => {
	it("replaces each marker with one space", () => {
		expect(stripSources("oi [Fonte: @canal] fim")).toBe("oi   fim");
		expect(stripSources("sem marca")).toBe("sem marca");
	});

	it("gives the same words before and after a conversion", () => {
		expect(wordsOf("Veja (Obra, p. 3).")).toBe("Veja Obra p 3");
		expect(wordsOf("Veja [Fonte: Obra, p. 3].")).toBe("Veja Obra p 3");
	});
});

describe("clipSources", () => {
	const MARKER = "[Fonte: Obra Inventada]";

	it("takes that many counted characters", () => {
		expect(clipSources("a".repeat(200), 159)).toBe("a".repeat(159));
		expect(clipSources("a".repeat(150) + MARKER + "b".repeat(50), 159)).toBe(
			"a".repeat(150) + MARKER + "b".repeat(9),
		);
	});

	it("keeps a marker whole or leaves it out once the exemption is spent", () => {
		const big = sized(291);

		expect(clipSources(big.repeat(3), 10)).toBe(big.repeat(2));
	});

	it("never cuts a marker that follows one too many", () => {
		const big = sized(291);
		const text = big.repeat(3) + "x".repeat(10) + big;

		expect(clipSources(text, 400)).toBe(big.repeat(3) + "x".repeat(10));
	});
});

describe("insertSource", () => {
	it.each([
		["abc", 3, "abc [Fonte: ]", 12],
		["", 0, "[Fonte: ]", 8],
		["ab cd", 3, "ab [Fonte: ] cd", 11],
		["ab\ncd", 3, "ab\n[Fonte: ] cd", 11],
	])("inserts into %o at %i", (text, at, expected, caret) => {
		expect(insertSource(text, at)).toEqual({ text: expected, caret });
	});

	it("moves a caret inside a marker to after it", () => {
		expect(insertSource("x [Fonte: Obra] y", 8).text).toBe(
			"x [Fonte: Obra] [Fonte: ] y",
		);
	});

	it("does not nest a second marker on a double press", () => {
		const once = insertSource("Frase inventada.", 16);
		const twice = insertSource(once.text, once.caret);

		expect(twice).toEqual(once);
	});

	it("goes back into an empty marker instead of adding one", () => {
		expect(insertSource("a [Fonte: \n ] b", 11)).toEqual({
			text: "a [Fonte: \n ] b",
			caret: 12,
		});
	});
});
