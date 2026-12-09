import { describe, expect, it } from "vitest";
import { canRemove, manageSections, sectionAsked } from "./group-manage";

const nobody = { isCreator: false, helps: false, siteModerator: false };

describe("the sections of Gerenciar", () => {
	it.each([
		["who created it", { isCreator: true }, ["pedidos", "pessoas", "dados"]],
		["who helps to lead", { helps: true }, ["pedidos", "pessoas"]],
		["a site moderator", { siteModerator: true }, ["pessoas", "dados"]],
		["anyone else", {}, []],
	])("gives %s their own", (_who, viewer, sections) => {
		expect(manageSections({ ...nobody, ...viewer })).toEqual(sections);
	});

	it("gives a site moderator who helps to lead all three", () => {
		expect(
			manageSections({ ...nobody, helps: true, siteModerator: true }),
		).toEqual(["pedidos", "pessoas", "dados"]);
	});
});

describe("the section the address asks for", () => {
	const helper = manageSections({ ...nobody, helps: true });

	it("is that one, for who has it", () => {
		expect(sectionAsked("pessoas", helper)).toBe("pessoas");
	});

	it("is the viewer's first one, for who does not have it", () => {
		expect(sectionAsked("dados", helper)).toBe("pedidos");
	});

	it("is none for who has no section", () => {
		expect(sectionAsked("pedidos", [])).toBeNull();
	});

	it.each([[null], [""], ["outra"]])("is none for %j", (asked) => {
		expect(sectionAsked(asked, helper)).toBeNull();
	});
});

describe("who can take a person out", () => {
	const member = { username: "noemi", isCreator: false, role: "member" };
	const helper = { username: "elias", isCreator: false, role: "moderator" };
	const creator = { username: "marta", isCreator: true, role: "moderator" };
	const viewer = (username: string, extra: Partial<typeof nobody>) => ({
		...nobody,
		...extra,
		username,
	});

	it.each([
		["the creator", viewer("marta", { isCreator: true })],
		["a site moderator", viewer("rute", { siteModerator: true })],
	])("lets %s take anyone else out but the creator", (_who, who) => {
		expect(canRemove(who, member)).toBe(true);
		expect(canRemove(who, helper)).toBe(true);
		expect(canRemove(who, creator)).toBe(false);
	});

	it("lets who helps to lead take plain participants out", () => {
		const who = viewer("tiago", { helps: true });

		expect(canRemove(who, member)).toBe(true);
		expect(canRemove(who, helper)).toBe(false);
		expect(canRemove(who, creator)).toBe(false);
	});

	it("offers nobody their own removal", () => {
		const who = viewer("noemi", { siteModerator: true });

		expect(canRemove(who, member)).toBe(false);
	});

	it("lets a plain participant take nobody out", () => {
		expect(canRemove(viewer("sara", {}), member)).toBe(false);
	});
});
