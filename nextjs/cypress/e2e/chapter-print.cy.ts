/// <reference types="cypress" />
/**
 * Printing (or saving as PDF) the comments of a chapter: the button on the
 * chapter page, the public page it leads to, and what reaches the paper.
 * Printing itself is the browser's; the real devices are checked by hand.
 */

import users from "../fixtures/users.json";
import bookFixture from "../fixtures/book-gn.json";
import type { SeedCommentInput, SeedUser } from "../tasks/db";

const PRINT_PATH = "/verses/gn/1/imprimir";
const PRINT_LINK = '[data-testid="chapter-print-link"]';
const SHEET = '[data-testid="print-document"]';
const TOOLBAR = '[data-testid="print-toolbar"]';
const SWITCH = 'nav[aria-label="Quais comentários imprimir"]';
const PRINT_BUTTON = "Imprimir ou salvar em PDF";

// Invented sentences: nothing here comes from a real comment.
const OVERVIEW = "Panorama inventado: o capítulo começa pela criação.";
const ON_VERSE_1 = "Nota inventada sobre o começo. Compare com o v. 3.";
const ON_VERSE_3 = "Nota inventada sobre a luz.";
const HIDDEN_BY_MODERATOR = "Texto que a moderação ocultou neste teste.";
const HIDDEN_WITH_ACCOUNT = "Texto ocultado junto com a conta neste teste.";
const OF_DISABLED_ACCOUNT = "Texto reexibido de uma conta desativada.";

const carol: SeedUser = {
	email: "carol@cypress.test",
	username: "carol",
	// Never signs in: any password from the shared fixtures will do.
	password: users.bob.password,
	disabled: true,
};

function seedBook(people: SeedUser[] = [users.alice, users.bob]) {
	cy.resetDb();
	cy.seedDb({
		users: people,
		books: [bookFixture.book],
		verses: bookFixture.verses,
		communities: [
			{ slug: "reformados", name: "Reformados", createdBy: "alice" },
			{ slug: "vazia", name: "Vazia", createdBy: "alice" },
		],
		communityMemberships: [
			{ username: "alice", communitySlug: "reformados", status: "approved" },
			{ username: "bob", communitySlug: "reformados", status: "pending" },
		],
	});
}

function seedComment(
	input: Partial<SeedCommentInput> & { verseNumber: number; text: string },
) {
	cy.task("db:seedComment", {
		username: "alice",
		abbrev: "gn",
		chapter: 1,
		bookReference: `Gn 1:${input.verseNumber}`,
		createdAt: "2026-03-05T15:00:00.000Z",
		...input,
	});
}

const headings = () =>
	cy.get(`${SHEET} h2`).then(($h2) => $h2.toArray().map((h) => h.textContent));

const comments = () =>
	cy
		.get(`${SHEET} article`)
		.then(($list) =>
			$list.toArray().map((a) => a.querySelectorAll("p")[1].textContent),
		);

describe("The print button on the chapter page", () => {
	beforeEach(() => seedBook());

	it("appears for anyone, only when the chapter has a visible comment", () => {
		cy.visit("/verses/gn/1");
		cy.contains("h1", "Gênesis 1").should("be.visible");
		cy.get(PRINT_LINK).should("not.exist");

		seedComment({
			verseNumber: 2,
			text: HIDDEN_BY_MODERATOR,
			hiddenReason: "moderator",
		});
		cy.reload();
		cy.contains("h1", "Gênesis 1").should("be.visible");
		cy.get(PRINT_LINK).should("not.exist");

		seedComment({ verseNumber: 1, text: OVERVIEW, onTitle: true });
		cy.reload();
		cy.get(PRINT_LINK)
			.should("be.visible")
			.and("contain", "Imprimir")
			.and("have.attr", "href", PRINT_PATH)
			.and("have.attr", "rel", "nofollow");
	});

	it("sits beside 'Marcar como lido' for a signed-in reader", () => {
		seedComment({ verseNumber: 1, text: ON_VERSE_1 });
		cy.loginAs(users.alice.email, users.alice.password);
		cy.viewport(375, 812);
		cy.visit("/verses/gn/1");

		cy.get('[data-testid="mark-as-read"]').then(($read) => {
			cy.get(PRINT_LINK).should(($print) => {
				const read = $read[0].getBoundingClientRect();
				const print = $print[0].getBoundingClientRect();
				expect(print.top, "same row").to.equal(read.top);
				expect(print.height, "same height").to.equal(read.height);
				expect(print.left, "to the right").to.be.greaterThan(read.right);
			});
		});
		// The tour still points at the read button alone.
		cy.get('[data-tour="mark-read-button"]')
			.find(PRINT_LINK)
			.should("not.exist");
	});
});

describe("The print page", () => {
	beforeEach(() => seedBook([users.alice, users.bob, carol]));

	it("opens for a reader with no account, in reading order", () => {
		seedComment({
			verseNumber: 3,
			text: ON_VERSE_3,
			username: "bob",
			tags: [],
		});
		seedComment({
			verseNumber: 1,
			text: ON_VERSE_1,
			username: "bob",
			tags: ["exegese"],
		});
		seedComment({ verseNumber: 1, text: OVERVIEW, onTitle: true });
		// Everything on verse 2 must stay out, and so must the verse.
		seedComment({
			verseNumber: 2,
			text: HIDDEN_BY_MODERATOR,
			hiddenReason: "moderator",
		});
		seedComment({
			verseNumber: 2,
			text: HIDDEN_WITH_ACCOUNT,
			username: "carol",
			hiddenReason: "account-disabled",
		});
		seedComment({
			verseNumber: 2,
			text: OF_DISABLED_ACCOUNT,
			username: "carol",
		});

		cy.visit("/verses/gn/1");
		cy.get(PRINT_LINK).click();
		cy.location("pathname").should("eq", PRINT_PATH);
		cy.title().should("eq", "Comentários de Gênesis 1 - Bible Comment");
		// Search engines read the response. (After a click, Next may keep the
		// chapter page's tag in <head> for a while, so the DOM is not asked.)
		cy.request(PRINT_PATH)
			.its("body")
			.should((body: string) => {
				expect(body.match(/<meta name="robots"[^>]*>/g)).to.deep.equal([
					'<meta name="robots" content="noindex, follow"/>',
				]);
			});

		cy.contains(`${SHEET} h1`, "Comentários de Gênesis 1");
		headings().should("deep.equal", [
			"Visão geral do capítulo",
			"Gênesis 1:1",
			"Gênesis 1:3",
		]);
		comments().should("deep.equal", [OVERVIEW, ON_VERSE_1, ON_VERSE_3]);
		cy.get(`${SHEET} article p:first-child`).then(($meta) => {
			expect($meta.toArray().map((p) => p.textContent)).to.deep.equal([
				"Gênesis 1 · alice · 05/03/2026 · Devocional",
				"Gênesis 1:1 · bob · 05/03/2026 · Exegese",
				"Gênesis 1:3 · bob · 05/03/2026 · Comentário",
			]);
		});
		cy.get(`${SHEET} blockquote`)
			.should("have.length", 2)
			.first()
			.should("have.text", bookFixture.verses[0].text);
		cy.get(`${SHEET} [data-testid="bible-ref"]`).should(
			"have.attr",
			"href",
			"/verses/gn/1#3",
		);
		cy.get(`${SHEET} footer`)
			.should("contain", `${Cypress.config("baseUrl")}/verses/gn/1`)
			.and("contain", "Gerado em ")
			.and("contain", "Os comentários são opiniões dos autores");
		cy.get(SWITCH).should("not.exist");

		// The whole response, not only what is on screen.
		cy.request(PRINT_PATH)
			.its("body")
			// A sentence with no reference link in it, so it is one string in HTML.
			.should("include", OVERVIEW)
			.and("not.include", HIDDEN_BY_MODERATOR)
			.and("not.include", HIDDEN_WITH_ACCOUNT)
			.and("not.include", OF_DISABLED_ACCOUNT)
			.and("not.include", bookFixture.verses[1].text);
	});

	it("says so when there is nothing to print", () => {
		cy.visit(PRINT_PATH);

		cy.contains(SHEET, "Este capítulo ainda não tem comentários.");
		cy.contains("a", "Voltar a Gênesis 1").should(
			"have.attr",
			"href",
			"/verses/gn/1",
		);
		cy.contains("button", PRINT_BUTTON).should("not.exist");
	});

	it("does not invent a chapter or a book", () => {
		for (const url of ["/verses/gn/abc/imprimir", "/verses/gn/99/imprimir"]) {
			cy.request({ url, failOnStatusCode: false })
				.its("status")
				.should("eq", 404);
		}
		cy.request({ url: "/verses/zz/1/imprimir", followRedirect: false })
			.its("redirectedToUrl")
			.should("eq", `${Cypress.config("baseUrl")}/`);
	});

	it("starts with the active community and can include everyone", () => {
		seedComment({
			verseNumber: 1,
			text: ON_VERSE_1,
			createdAt: "2026-03-01T15:00:00.000Z",
		});
		seedComment({ verseNumber: 1, text: ON_VERSE_3, username: "bob" });
		seedComment({
			verseNumber: 1,
			text: OVERVIEW,
			username: "bob",
			onTitle: true,
		});

		cy.visit("/verses/gn/1", {
			onBeforeLoad(win) {
				win.localStorage.setItem("bc:community-filter:anon", "reformados");
			},
		});
		cy.get(PRINT_LINK).should(
			"have.attr",
			"href",
			`${PRINT_PATH}?comunidade=reformados`,
		);
		cy.get(PRINT_LINK).click();

		cy.contains(SHEET, "Somente membros da comunidade Reformados");
		comments().should("deep.equal", [ON_VERSE_1]);
		cy.contains(`${SWITCH} a`, "Só da comunidade (1)").should(
			"have.attr",
			"aria-current",
			"page",
		);

		cy.contains(`${SWITCH} a`, "Todos (3)").should(
			"not.have.attr",
			"aria-current",
		);
		cy.contains(`${SWITCH} a`, "Todos (3)").click();
		cy.location("search").should("eq", "?comunidade=reformados&todos=1");
		cy.contains(SHEET, "Todos os comentários");
		// The member first, although the other comment of the verse is newer.
		comments().should("deep.equal", [OVERVIEW, ON_VERSE_1, ON_VERSE_3]);

		cy.contains(`${SWITCH} a`, "Só da comunidade (1)").click();
		cy.location("search").should("eq", "?comunidade=reformados");
		comments().should("deep.equal", [ON_VERSE_1]);
	});

	it("does not fall back to everyone when the community wrote nothing", () => {
		seedComment({ verseNumber: 1, text: ON_VERSE_1 });
		cy.visit(`${PRINT_PATH}?comunidade=vazia`);

		cy.contains(SHEET, "Nenhum comentário de membros de Vazia neste capítulo.");
		cy.get(`${SHEET} article`).should("not.exist");
		cy.contains("button", PRINT_BUTTON).should("not.exist");
		cy.contains(`${SWITCH} a`, "Todos (1)").click();
		comments().should("deep.equal", [ON_VERSE_1]);
	});

	it("shows everything for an unknown community", () => {
		seedComment({ verseNumber: 1, text: ON_VERSE_1, username: "bob" });
		cy.visit(`${PRINT_PATH}?comunidade=nenhuma`);

		comments().should("deep.equal", [ON_VERSE_1]);
		cy.get(SWITCH).should("not.exist");
	});

	it("fits a phone even with names that have nowhere to break", () => {
		// The longest a username and a community name may be.
		const username = "m".repeat(40);
		const name = "M".repeat(60);
		cy.resetDb();
		cy.seedDb({
			users: [{ ...users.alice, username }],
			books: [bookFixture.book],
			verses: bookFixture.verses,
			communities: [{ slug: "longa", name, createdBy: username }],
			communityMemberships: [
				{ username, communitySlug: "longa", status: "approved" },
			],
		});
		seedComment({ verseNumber: 1, text: ON_VERSE_1, username });
		cy.viewport(320, 640);
		cy.visit(`${PRINT_PATH}?comunidade=longa`);

		cy.contains(SHEET, name).should("be.visible");
		comments().should("deep.equal", [ON_VERSE_1]);
		cy.document().should((doc) => {
			const page = doc.documentElement;
			expect(page.scrollWidth, "no sideways scroll").to.be.at.most(
				page.clientWidth,
			);
		});
	});
});

describe("Printing", () => {
	beforeEach(() => {
		seedBook();
		seedComment({ verseNumber: 1, text: ON_VERSE_1 });
	});

	it("opens the browser's print window on request, never by itself", () => {
		cy.visit(PRINT_PATH, {
			onBeforeLoad(win) {
				cy.stub(win, "print").as("print");
			},
		});
		cy.contains("Para salvar em PDF").should("be.visible");
		cy.get("@print").should("not.have.been.called");

		cy.contains("button", PRINT_BUTTON).click();
		cy.get("@print").should("have.been.calledOnce");
	});

	it("copies the address, or shows it when copying fails", () => {
		const address = `${Cypress.config("baseUrl")}${PRINT_PATH}`;
		cy.visit(PRINT_PATH, {
			onBeforeLoad(win) {
				cy.stub(win.navigator.clipboard, "writeText")
					.as("copy")
					.onFirstCall()
					.resolves()
					.onSecondCall()
					.rejects(new Error("denied"));
			},
		});

		cy.contains("button", "Copiar endereço").click();
		cy.get("@copy").should("have.been.calledOnceWith", address);
		cy.contains("Endereço copiado.").should("be.visible");
		cy.contains(TOOLBAR, address).should("not.exist");

		cy.contains("button", "Copiar endereço").click();
		cy.contains("Não foi possível copiar o endereço.").should("be.visible");
		cy.contains(TOOLBAR, address).should("be.visible");
	});

	it("explains what to do inside an app that cannot print", () => {
		const address = `${Cypress.config("baseUrl")}${PRINT_PATH}?comunidade=reformados`;
		cy.visit(address, {
			onBeforeLoad(win) {
				Object.defineProperty(win.navigator, "userAgent", {
					value:
						"Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36",
				});
			},
		});

		cy.contains('[role="status"]', "Este aplicativo não consegue imprimir.")
			.should("be.visible")
			.and("contain", "abra no Chrome ou no Safari");
		cy.contains("button", PRINT_BUTTON).should("not.exist");
		cy.contains(`${TOOLBAR} p`, address).should("have.text", address);
		cy.contains("button", "Copiar endereço").should("be.visible");

		// The address on screen follows the switch.
		cy.contains(`${SWITCH} a`, "Todos").click();
		cy.contains(`${TOOLBAR} p`, address).should(
			"have.text",
			`${address}&todos=1`,
		);
	});
});

describe("On paper", () => {
	// Only Chromium (which includes Cypress' Electron) can fake the print media.
	// Inside cy.then, so it runs in turn with the commands and not while they
	// are being queued.
	const emulate = (media: "print" | "") =>
		cy.then(() =>
			Cypress.automation("remote:debugger:protocol", {
				command: "Emulation.setEmulatedMedia",
				params: { media },
			}),
		);

	const darkTheme = {
		onBeforeLoad(win: Cypress.AUTWindow) {
			win.localStorage.setItem("theme", "dark");
		},
	};

	beforeEach(() => {
		// Unverified, so the e-mail banner is one more thing to leave out.
		seedBook([{ ...users.alice, emailVerified: false }, users.bob]);
		seedComment({ verseNumber: 1, text: OVERVIEW, onTitle: true });
		seedComment({ verseNumber: 1, text: ON_VERSE_1, username: "bob" });
		seedComment({ verseNumber: 3, text: ON_VERSE_3, username: "bob" });
		// A second one on a verse, which no heading holds.
		seedComment({ verseNumber: 3, text: OVERVIEW, username: "alice" });
		cy.loginAs(users.alice.email, users.alice.password);
	});

	afterEach(() => {
		emulate("");
	});

	[
		{ width: 375, height: 812, chrome: '[data-testid="mobile-tabbar"]' },
		{ width: 1280, height: 800, chrome: '[data-testid="desktop-help-fab"]' },
	].forEach(({ width, height, chrome }) => {
		it(`prints only the sheet, light even in the dark theme, at ${width}px`, () => {
			cy.viewport(width, height);
			cy.visit("/verses/gn/1", darkTheme);
			cy.get("html").should("have.class", "dark");

			cy.get(PRINT_LINK).click();
			cy.get(SHEET).should("be.visible");
			cy.get("html").should("not.have.class", "dark");
			// On screen the app's bars are there, so hiding them means something.
			cy.get(chrome).should("be.visible");
			cy.get('[data-testid="email-verification-banner"]').should("be.visible");

			emulate("print");
			cy.get(SHEET).should("be.visible");
			cy.get(TOOLBAR).should("not.be.visible");
			cy.get('[data-testid="mobile-tabbar"]').should("not.be.visible");
			cy.get('[data-testid="desktop-help-fab"]').should("not.be.visible");
			cy.get('[data-testid="email-verification-banner"]').should(
				"not.be.visible",
			);
			cy.get("body > [data-print-page]").should("exist");
			cy.get("body > :not([data-print-page])").each(($other) => {
				expect(getComputedStyle($other[0]).display).to.equal("none");
			});
			cy.get("body")
				.should("have.css", "background-color", "rgb(255, 255, 255)")
				.and("have.css", "padding-bottom", "0px");
			// No comment may be cut: each is held by itself, or by the box that
			// the first of a section shares with the heading. Not the first of all:
			// holding it can leave the title alone on page 1.
			cy.get(`${SHEET} article`)
				.should("have.length", 4)
				.each(($article, index) => {
					const boxes = [$article[0], $article[0].parentElement as HTMLElement];
					const rules = boxes.map((b) => getComputedStyle(b).breakInside);
					if (index === 0) expect(rules).to.not.include("avoid");
					else expect(rules).to.include("avoid");
				});
			// A heading travels with its first comment. The one under the title
			// is at the top of page 1 and needs no rule.
			cy.get(`${SHEET} h2`).each(($h2, index) => {
				const together = $h2[0].parentElement as HTMLElement;
				expect(getComputedStyle(together).breakInside).to.equal(
					index === 0 ? "auto" : "avoid",
				);
				expect(together.querySelector("article")).to.not.equal(null);
			});

			emulate("");
			cy.contains("a", "Voltar a Gênesis 1").click();
			cy.location("pathname").should("eq", "/verses/gn/1");
			cy.get("html").should("have.class", "dark");
		});
	});

	it("draws sources as the reader does, framed where grey does not print", () => {
		const text = [
			'"Uma passagem inventada para este teste, citada de um livro que não há."',
			"[Fonte: Ana Reis, Quietude, p. 3]",
			"",
			"Como diz Rute Nunes em [Fonte: Recomeços, p. 4], a espera ensina.",
			"[Fonte: Atlas Inventado]",
		].join("\n");
		const source = (placement: string) =>
			`${SHEET} [data-testid="comment-source"][data-placement="${placement}"]`;
		seedComment({ verseNumber: 2, text });
		cy.visit(PRINT_PATH, darkTheme);
		cy.get(SHEET).should("be.visible");
		emulate("print");

		cy.get(`${SHEET} [data-testid="comment-quote"]`)
			.should("have.css", "display", "block")
			.and("have.css", "border-left-width", "3px");
		cy.get(source("attached"))
			.should("have.css", "display", "block")
			.and("contain", "Ana Reis, Quietude, p. 3");
		cy.get(source("line"))
			.should("have.css", "display", "block")
			.and("have.css", "border-top-style", "solid")
			.find("svg")
			.should("be.visible");
		cy.get(source("inline"))
			.should("have.css", "display", "inline")
			.and("have.css", "border-top-style", "solid");
		// "[Fonte:" is read aloud and copied, not printed.
		cy.contains(`${SHEET} [data-testid="comment-source"] span`, "[Fonte:")
			.invoke("outerWidth")
			.should("be.lte", 1);
	});

	it("is light on a direct visit too, and keeps the saved theme", () => {
		cy.visit(PRINT_PATH, darkTheme);

		cy.get(SHEET).should("be.visible");
		cy.get("html").should("not.have.class", "dark");
		cy.window().its("localStorage.theme").should("eq", "dark");
	});
});

describe("Terms of use", () => {
	it("allow printing for study and in church", () => {
		cy.visit("/terms");

		cy.contains("imprimir ou salvar em PDF")
			.should("contain", "estudo pessoal e uso na igreja")
			.and("contain", "cite o autor de cada um")
			.and("contain", "não haja fim comercial")
			.and("contain", "Ao publicar um comentário, você autoriza esse uso.");
	});
});
