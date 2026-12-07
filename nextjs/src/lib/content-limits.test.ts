import { describe, expect, it } from "vitest";
import { assertDiscussionContent, titleToEdit } from "./content-limits";

const LONG = "Uma pergunta inventada, bem comprida. ".repeat(7);

describe("the title an edit form starts with", () => {
	it("is the stored title", () => {
		expect(titleToEdit("Sobre a luz", LONG)).toBe("Sobre a luz");
	});

	it("comes from the question of a thread without one, short enough to save", () => {
		const title = titleToEdit("", LONG);

		expect(title).toBe(LONG.slice(0, 140));
		expect(() => assertDiscussionContent(title, LONG)).not.toThrow();
	});

	it("is a single line", () => {
		expect(titleToEdit(undefined, "Primeira linha\r\nSegunda")).toBe(
			"Primeira linha Segunda",
		);
	});

	it("does not end in half a character", () => {
		const title = titleToEdit("", `${"a".repeat(139)}\u{1F4D6}`);

		expect(title).toBe("a".repeat(139));
	});
});
