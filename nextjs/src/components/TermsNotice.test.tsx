import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PrivacyPage from "@/app/privacy/page";
import TermsPage from "@/app/terms/page";
import { termsEffectiveDateLabel } from "@/lib/terms";
import { TermsNotice } from "./TermsNotice";

const render = () => renderToStaticMarkup(createElement(TermsNotice));

describe("TermsNotice", () => {
	it("says what changed and links to the terms", () => {
		const html = render();

		expect(html).toContain(
			"Os Termos de Uso mudaram: os comentários publicados podem ser impressos ou salvos em PDF para estudo pessoal e uso na igreja, citando o autor e sem fim comercial.",
		);
		expect(html).toMatch(/<a[^>]*href="\/terms"[^>]*>Ver os Termos<\/a>/);
	});

	it("announces no use that the terms do not give", () => {
		const terms = renderToStaticMarkup(createElement(TermsPage));

		// Section 5 asks for both: the author named, and no commercial purpose.
		expect(terms).toContain("desde que cite o autor");
		expect(terms).toContain("não haja fim comercial");
		expect(render()).toContain("citando o autor e sem fim comercial.");
	});

	it("is a named landmark with a named close button", () => {
		const html = render();

		expect(html).toContain('<aside aria-label="Mudança nos Termos de Uso"');
		expect(html).toContain('aria-label="Fechar aviso sobre os Termos de Uso"');
		expect(html).toContain('<span aria-hidden="true">✕</span>');
	});

	it("is kept out of search result snippets", () => {
		// Google honours data-nosnippet only on span, div and section elements:
		// on the <aside> itself it would do nothing.
		expect(render()).toMatch(
			/<(div|span|section)\s[^>]*data-nosnippet[^>]*><p[^>]*>Os Termos de Uso mudaram/,
		);
	});
});

describe("the pages around the notice", () => {
	it("dates the terms with the same day the notice counts from", () => {
		const html = renderToStaticMarkup(createElement(TermsPage));

		expect(html.replace(/<!-- -->/g, "")).toContain(
			`Vigente a partir de ${termsEffectiveDateLabel()}.`,
		);
	});

	it("lists closing it among what stays on the device", () => {
		const html = renderToStaticMarkup(createElement(PrivacyPage));

		expect(html.replace(/\s+/g, " ")).toContain(
			"a dispensa do aviso de mudança nos Termos",
		);
	});
});
