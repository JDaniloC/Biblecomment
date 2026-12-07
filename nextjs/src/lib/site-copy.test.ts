import { describe, expect, it } from "vitest";
import { SITE_DESCRIPTION } from "./site-copy";

describe("SITE_DESCRIPTION", () => {
	it("says the comments are written by people", () => {
		expect(SITE_DESCRIPTION).toContain("escritos por pessoas da comunidade");
	});

	it("fits a search result snippet", () => {
		expect(SITE_DESCRIPTION.length).toBeLessThanOrEqual(160);
	});

	it("keeps the search terms", () => {
		for (const term of ["Bíblia comentada", "exegese", "estudos bíblicos"]) {
			expect(SITE_DESCRIPTION).toContain(term);
		}
	});
});
