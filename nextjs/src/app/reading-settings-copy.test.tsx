import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PrivacyPage from "@/app/privacy/page";
import { USER_DATA_EXPORT_NOT_INCLUDED } from "@/domain/dto/UserDataExportDTO";
import { CHAPTER_TUTORIAL } from "@/lib/tutorial-config";

// What the app says about the reading settings, wherever it lists them.

const PHRASE =
	"ajustes de leitura (tamanho do texto, fonte, largura, cor da página, alinhamento e maiúsculas)";

describe("texts about the reading settings", () => {
	it("lists them in the privacy policy among what stays in the browser", () => {
		const page = renderToStaticMarkup(createElement(PrivacyPage))
			.replace(/<[^>]+>/g, "")
			.replace(/\s+/g, " ");
		expect(page).toContain(PHRASE);
		expect(page).toContain("sugestão de instalar o app");
	});

	it("lists them in the data export among what is left out", () => {
		const browserOnly = USER_DATA_EXPORT_NOT_INCLUDED.find(
			(entry) => entry.data === "Dados guardados só no navegador",
		);
		expect(browserOnly?.reason).toContain(PHRASE);
		expect(browserOnly?.reason).toContain("sugestão de instalar o app");
	});

	it("introduces the Aa button in the chapter tour", () => {
		const step = CHAPTER_TUTORIAL.find(
			(s) => s.element === '[data-tour="chapter-tools"]',
		);
		expect(step?.popover?.description).toBe(
			"Toque em Aa para ajustar o tamanho do texto, a fonte, a largura (em telas maiores), a cor da página, o alinhamento e as maiúsculas. Para ouvir o capítulo, use a barra de áudio na parte de baixo da tela.",
		);
	});
});
