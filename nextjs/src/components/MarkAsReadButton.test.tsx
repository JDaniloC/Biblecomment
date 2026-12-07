import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BUTTON_VARIANTS } from "./Button";
import { MarkAsReadButton } from "./MarkAsReadButton";

vi.mock("@/contexts/NotificationContext", () => ({
	useNotification: () => ({ handleNotification: () => undefined }),
}));
vi.mock("@/services/chapter-progress", () => ({ chapterProgressService: {} }));

describe("MarkAsReadButton", () => {
	it("takes its colours from the shared primary variant once read", () => {
		const html = renderToStaticMarkup(
			createElement(MarkAsReadButton, {
				abbrev: "gn",
				chapter: 1,
				initialRead: true,
				enabled: true,
			}),
		);

		// Button.test.tsx holds that variant to 4.5:1, hover included. Once it
		// had its own hover colour and the label vanished on a light page.
		expect(html).toContain(BUTTON_VARIANTS.primary);
	});
});
