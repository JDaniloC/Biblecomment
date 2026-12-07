import { describe, expect, it } from "vitest";
import { dateFormat } from "./iconFunction";

describe("dateFormat", () => {
	it("formats the ISO string an API response carries", () => {
		expect(dateFormat("2026-03-05T12:00:00.000Z")).toBe("05/03/2026");
	});

	// A server action hands the client real Date objects: the profile page
	// renders one right after an edit, and used to crash on it.
	it("formats the Date a server action returns", () => {
		expect(dateFormat(new Date("2026-03-05T12:00:00.000Z"))).toBe("05/03/2026");
	});
});
