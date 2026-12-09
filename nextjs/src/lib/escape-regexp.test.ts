import { describe, it, expect } from "vitest";
import { escapeRegExp } from "./escape-regexp";

describe("escapeRegExp", () => {
	it("escapes RegExp metacharacters", () => {
		expect(escapeRegExp("a.b*c")).toBe("a\\.b\\*c");
	});

	it("escapes the full metachar set", () => {
		expect(escapeRegExp(".*+?^${}()|[]\\")).toBe(
			"\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\",
		);
	});

	it("leaves plain text untouched", () => {
		expect(escapeRegExp("graça jo")).toBe("graça jo");
	});

	it("produces a RegExp that matches the literal substring", () => {
		const rx = new RegExp(escapeRegExp("a.b*c"));
		expect(rx.test("x a.b*c y")).toBe(true);
		expect(rx.test("axbxc")).toBe(false);
	});

	// The database refuses a pattern that holds the character itself.
	it("writes a null character as its escape, still matching only it", () => {
		const pattern = escapeRegExp("a\u000012\u0000");
		const rx = new RegExp(`^${pattern}$`);

		expect(pattern).toBe("a\\x0012\\x00");
		expect(rx.test("a\u000012\u0000")).toBe(true);
		expect(rx.test("a12")).toBe(false);
	});
});
