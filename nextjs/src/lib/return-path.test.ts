import { describe, expect, it } from "vitest";
import { returnPath } from "./return-path";

const SITE = "https://biblecomment.test";

describe("returnPath", () => {
	it.each([
		["/verses/gn/1#2", "/verses/gn/1#2"],
		["/communities/x?convite=abc", "/communities/x?convite=abc"],
		["/search?q=amor%20e%20f%C3%A9#r", "/search?q=amor%20e%20f%C3%A9#r"],
		["/", "/"],
		["profile", "/profile"],
		["/%2F%2Fx.test", "/%2F%2Fx.test"],
		["https://biblecomment.test/profile?tab=badges", "/profile?tab=badges"],
	])("keeps %j as a path of this site", (value, path) => {
		expect(returnPath(value, SITE)).toBe(path);
	});

	it.each([null, undefined, ""])("answers /home for %j", (value) => {
		expect(returnPath(value, SITE)).toBe("/home");
	});

	it.each([
		"https://x.test/a",
		"http://biblecomment.test/a",
		"https://biblecomment.test:8443/a",
		"https://biblecomment.test.x.test/a",
		"https://biblecomment.test@x.test/a",
		"//x.test",
		"/\\x.test",
		"\\\\x.test",
		"/\t/x.test",
		"/\n/x.test",
	])("answers /home for another site: %j", (value) => {
		expect(returnPath(value, SITE)).toBe("/home");
	});

	it.each([
		"https://biblecomment.test//x.test",
		"/.//x.test",
		"/..//x.test",
		"/%2e%2e//x.test",
	])("answers /home for a path that starts with two slashes: %j", (value) => {
		expect(returnPath(value, SITE)).toBe("/home");
	});

	it.each([
		"javascript:alert(1)", // skipcq: JS-0087
		"JavaScript:alert(1)", // skipcq: JS-0087
		" javascript:alert(1)", // skipcq: JS-0087
		"java\tscript:alert(1)",
		"data:text/html,hello",
		"blob:https://biblecomment.test/0b6f",
		"mailto:someone@x.test",
		"https://[",
	])("answers /home for what is not the address of a page: %j", (value) => {
		expect(returnPath(value, SITE)).toBe("/home");
	});
});
