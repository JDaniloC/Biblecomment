import { describe, expect, it } from "vitest";
import { diffWords, type DiffPart } from "./text-diff";

const changed = (parts: DiffPart[]) =>
	parts.filter((p) => p.changed).map((p) => p.text);
const joined = (parts: DiffPart[]) => parts.map((p) => p.text).join("");

describe("diffWords", () => {
	it("marks only the word that changed, on each side", () => {
		const diff = diffWords("A ordem vem antes.", "A paciência vem antes.");

		expect(changed(diff.before)).toEqual(["ordem"]);
		expect(changed(diff.after)).toEqual(["paciência"]);
		expect(joined(diff.before)).toBe("A ordem vem antes.");
		expect(joined(diff.after)).toBe("A paciência vem antes.");
	});

	it("keeps a rewritten phrase in one piece", () => {
		const diff = diffWords("Deus criou os céus.", "Deus fez a luz.");

		expect(changed(diff.before)).toEqual(["criou os céus"]);
		expect(changed(diff.after)).toEqual(["fez a luz"]);
	});

	it("marks added text on the new side only", () => {
		const diff = diffWords("Primeira frase.", "Primeira frase. Segunda.");

		expect(changed(diff.before)).toEqual([]);
		expect(changed(diff.after)).toEqual([" Segunda."]);
	});

	it("marks removed text on the old side only", () => {
		const diff = diffWords("Antes e depois.", "Antes.");

		expect(changed(diff.before)).toEqual([" e depois"]);
		expect(changed(diff.after)).toEqual([]);
	});

	it("sees an accent or a punctuation mark that changed", () => {
		const diff = diffWords("Ele e bom.", "Ele é bom!");

		expect(changed(diff.after)).toEqual(["é", "!"]);
	});

	it("ignores the line breaks and outer space a text box rewrites", () => {
		const diff = diffWords("Uma linha.\r\nOutra. ", "Uma linha.\nOutra.");

		expect(changed(diff.before)).toEqual([]);
		expect(changed(diff.after)).toEqual([]);
	});

	it("marks the whole middle of a very long rewrite", () => {
		const long = (word: string) =>
			`Começo. ${Array.from({ length: 3000 }, (_, i) => `${word}${i}`).join(" ")} Fim.`;

		const diff = diffWords(long("a"), long("b"));

		expect(changed(diff.before)).toHaveLength(1);
		expect(joined(diff.before)).toBe(long("a"));
		expect(joined(diff.after)).toBe(long("b"));
	});
});
