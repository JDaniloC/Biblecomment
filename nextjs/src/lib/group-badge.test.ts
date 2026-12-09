import { describe, expect, it } from "vitest";
import { GROUP_COLORS, groupColor, groupInitials } from "./group-badge";

describe("the initials of a group", () => {
	it.each([
		["Escola Bíblica da Vila Nova", "EB"],
		["Mulheres que Oram", "MO"],
		["Jovens da Graça", "JG"],
		["Paulo e Silas", "PS"],
		["Casa do Oleiro", "CO"],
		["  das  águas vivas ", "ÁV"],
		["Vigias", "V"],
		["(Turma) 2", "T2"],
	])("%s reads %s", (name, initials) => {
		expect(groupInitials(name)).toBe(initials);
	});

	it("keeps a small word when the name has nothing else", () => {
		expect(groupInitials("Da")).toBe("D");
	});

	it("is blank for a name without letters or numbers", () => {
		expect(groupInitials("✝️")).toBe("");
	});
});

describe("the colour of a group", () => {
	const slugs = ["vigias", "jovens", "escola-biblica", "mulheres", "cartas"];

	it("is one of the four, and the same every time", () => {
		for (const slug of slugs) {
			expect(GROUP_COLORS).toContain(groupColor(slug));
			expect(groupColor(slug)).toBe(groupColor(slug));
		}
	});

	it("differs between groups", () => {
		expect(new Set(slugs.map(groupColor)).size).toBeGreaterThan(1);
	});
});
