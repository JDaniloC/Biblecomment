import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PrivacyPage from "@/app/privacy/page";
import { USER_DATA_EXPORT_NOT_INCLUDED } from "@/domain/dto/UserDataExportDTO";
import {
	CHAPTER_TUTORIAL,
	COMMUNITIES_TUTORIAL,
	COMMUNITY_DETAIL_TUTORIAL,
	TUTORIALS,
} from "@/lib/tutorial-config";

// What the app says about groups, in the privacy policy, the export and the
// tours.

const privacy = renderToStaticMarkup(createElement(PrivacyPage))
	.replace(/<[^>]+>/g, "")
	.replace(/\s+/g, " ");

const browserOnly =
	USER_DATA_EXPORT_NOT_INCLUDED.find(
		(entry) => entry.data === "Dados guardados só no navegador",
	)?.reason ?? "";

const SENT_ALONG =
	"O grupo escolhido em “Lendo com” também fica no navegador; ao abrir um capítulo, o nome dele no endereço vai junto no pedido dos comentários, para destacar as notas do grupo.";

const spoken = (steps: typeof COMMUNITIES_TUTORIAL) =>
	steps
		.map((step) => `${step.popover?.title} ${step.popover?.description}`)
		.join(" ");

describe("the privacy policy on groups", () => {
	it("calls them groups throughout", () => {
		expect(privacy).toContain(
			"grupos (os que você criou, os de que participa e os que segue)",
		);
		expect(privacy).not.toMatch(/comunidade/i);
	});

	it("says that readers with the group see which notes are yours", () => {
		expect(privacy).toContain(
			"Nos capítulos, quem lê com um desses grupos vê quais são os seus.",
		);
	});

	it("says that the chosen group goes with the request for comments", () => {
		expect(privacy).toContain(SENT_ALONG);
		expect(browserOnly).toContain(SENT_ALONG);
	});
});

describe("the tours on groups", () => {
	const groupTours = [
		spoken(COMMUNITIES_TUTORIAL),
		spoken(COMMUNITY_DETAIL_TUTORIAL),
	].join(" ");

	it("call them groups", () => {
		expect(groupTours).toMatch(/grupo/i);
		expect(groupTours).not.toMatch(/comunidade/i);
		const entry = TUTORIALS.find((row) => row.label === "Grupos");
		expect(entry?.description).toBe("Criar, encontrar e ler com um grupo.");
	});

	it("say how to read with a group and what taking part is for", () => {
		expect(groupTours).toContain(
			"Toque em “Ler com este grupo” e as notas dele aparecem primeiro em cada capítulo. Participar é só para os seus comentários contarem para o grupo.",
		);
	});

	it("say where the reader's own groups are on the list", () => {
		expect(spoken(COMMUNITIES_TUTORIAL)).toContain(
			"Os seus grupos aparecem em cima; abaixo, os outros.",
		);
	});

	it("show that a note's reference opens the comment", () => {
		const step = COMMUNITY_DETAIL_TUTORIAL.find(
			(row) => row.element === '[data-tour="community-notes"]',
		);

		expect(step?.popover).toMatchObject({
			title: "Notas do grupo",
			description: "Toque na referência para abrir o comentário no capítulo.",
		});
	});

	it("point to the chooser in the account menu by its name", () => {
		expect(spoken(CHAPTER_TUTORIAL)).toContain(
			"Aqui também fica o seletor “Lendo com”: escolha um dos seus grupos para ver primeiro as notas dele.",
		);
	});
});
