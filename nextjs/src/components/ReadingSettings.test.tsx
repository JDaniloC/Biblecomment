import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReadingSettingsButton } from "./ReadingSettings";

describe("ReadingSettingsButton", () => {
	// No placeholder while the page hydrates: the header must not jump.
	it("is already the Aa button in the server's HTML, with the window closed", () => {
		const html = renderToStaticMarkup(createElement(ReadingSettingsButton));
		expect(html).toContain('data-testid="reading-settings-button"');
		expect(html).toContain('aria-label="Ajustes de leitura"');
		expect(html).toContain('aria-haspopup="dialog"');
		expect(html).toContain(">Aa</span>");
		expect(html).not.toContain('role="dialog"');
	});
});
