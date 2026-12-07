import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TagBadges } from "./TagBadges";

describe("TagBadges", () => {
	it("keeps the category colour and hands it to the page colours", () => {
		const html = renderToStaticMarkup(
			createElement(TagBadges, { tags: ["devocional"] }),
		);
		// `bc-tag` and `--bc-tag` let a page colour darken the label.
		expect(html).toMatch(/class="bc-tag /);
		expect(html).toContain("color:#e11d48");
		expect(html).toContain("--bc-tag:#e11d48");
	});
});
