/// <reference types="cypress" />
/**
 * Sources written inside a comment as "[Fonte: …]": a bar under a quoted
 * passage, a band otherwise, the "Inserir fonte" button of the three editors and
 * a limit that does not count the markers. Every sentence here is invented.
 */

import users from "../fixtures/users.json";
import bookFixture from "../fixtures/book-gn.json";

const PANEL = '[data-testid="comments-sidebar"]';
const QUOTE = '[data-testid="comment-quote"]';
const SOURCE = '[data-testid="comment-source"]';
const INSERT = '[data-testid="insert-source"]';
const COMPOSER = '[data-testid="comment-composer-textarea"]';

const QUOTED_PASSAGE =
	'"A paciência inventada para este teste ensina a esperar sem pressa."';
const SOURCED = [
	"Escrevo sobre a espera.",
	QUOTED_PASSAGE,
	"[Fonte: Ana Reis, Quietude, p. 3]",
	"",
	"Como diz Rute Nunes em [Fonte: Recomeços, p. 4], a espera ensina.",
	"[Fonte: Atlas Inventado]",
].join("\n");

/** Longer than the 200 the editors ask for, with no source. */
const PROSE = "Uma frase inventada apenas para o teste. ".repeat(6).trim();

function visit(path: string) {
	cy.visit(path, {
		onBeforeLoad(win) {
			win.localStorage.setItem(
				"tutorialsCompleted",
				JSON.stringify([
					"chapter-v1",
					"home-v1",
					"communities-v1",
					"discussions-v1",
					"profile-v1",
				]),
			);
		},
	});
}

function openVerse(verseNumber: number) {
	cy.get(`li#${verseNumber} button`).first().click();
	cy.get(PANEL).should("be.visible");
}

function seedComment(text: string) {
	return cy.task<{ id: string }>("db:seedComment", {
		username: "alice",
		abbrev: "gn",
		chapter: 1,
		verseNumber: 1,
		bookReference: "Gn 1:1",
		text,
		tags: ["devocional"],
	});
}

/** Fills a React textarea at once: typing a thousand characters takes long. */
function fill(selector: string, value: string) {
	cy.get(selector).then(($textarea) => {
		const win = $textarea[0].ownerDocument.defaultView as Window &
			typeof globalThis;
		const { set } = Object.getOwnPropertyDescriptor(
			win.HTMLTextAreaElement.prototype,
			"value",
		) as PropertyDescriptor;
		set?.call($textarea[0], value);
		$textarea[0].dispatchEvent(new win.Event("input", { bubbles: true }));
	});
	cy.get(selector).should("have.value", value);
}

function caretAt(selector: string, position: number) {
	cy.get(selector)
		.focus()
		.then(($textarea) => {
			($textarea[0] as HTMLTextAreaElement).setSelectionRange(
				position,
				position,
			);
		});
}

function storedTexts() {
	return cy
		.request("/api/comments/chapter/gn/1/1")
		.then((res) =>
			[
				...(res.body.titleComments ?? []),
				...(res.body.prioritized ?? []),
				...(res.body.others ?? []),
			].map((comment: { text: string }) => comment.text),
		);
}

function editFromReader(commentId: string) {
	cy.get(`[data-testid="comment-menu-${commentId}"]`).click();
	cy.contains('[role="menuitem"]', "Editar").click();
}

beforeEach(() => {
	cy.resetDb();
	cy.seedDb({
		users: [users.alice],
		books: [bookFixture.book],
		verses: bookFixture.verses,
	});
});

describe("Sources in the reader", () => {
	it("puts a bar under a quoted passage and bands elsewhere", () => {
		seedComment(SOURCED);
		visit("/verses/gn/1");
		openVerse(1);

		cy.contains(`${PANEL} p`, "Escrevo sobre").should("have.text", SOURCED);
		cy.get(`${PANEL} ${QUOTE}`)
			.should("have.length", 1)
			.and("contain", QUOTED_PASSAGE)
			.and("have.css", "display", "block")
			.and("have.css", "border-left-width", "3px");
		cy.get(`${PANEL} ${SOURCE}`).should("have.length", 3);
		cy.get(`${PANEL} ${QUOTE} ${SOURCE}[data-placement="attached"]`)
			.should("have.css", "display", "block")
			.and("contain", "Ana Reis, Quietude, p. 3");
		cy.get(`${PANEL} ${SOURCE}[data-placement="inline"]`).should(
			"have.css",
			"display",
			"inline",
		);
		cy.get(`${PANEL} ${SOURCE}[data-placement="line"]`)
			.should("have.css", "display", "block")
			.find("svg")
			.should("be.visible");
		// The syntax is there to be read aloud and copied, not to be seen.
		cy.contains(`${PANEL} ${SOURCE} span`, "[Fonte:")
			.invoke("outerWidth")
			.should("be.lte", 1);
	});
});

describe("Inserir fonte", () => {
	beforeEach(() => {
		cy.loginAs(users.alice.email, users.alice.password);
	});

	it("publishes a quotation with its source from the composer", () => {
		const before = `${PROSE}\n"Esperar também é confiar."\n`;
		const written = `${before}[Fonte: Ana Reis, p. 3]`;

		visit("/verses/gn/1");
		openVerse(1);
		cy.contains("button", "Comentar").click();
		cy.get(COMPOSER).type(`${PROSE}{enter}"Esperar também é confiar."{enter}`, {
			delay: 0,
		});
		cy.get(INSERT)
			.should("have.attr", "aria-describedby")
			.then((id) => {
				cy.get(`[id="${String(id)}"]`).should("contain", "não contam");
			});
		cy.get(INSERT).click();
		cy.focused().should(
			"have.attr",
			"data-testid",
			"comment-composer-textarea",
		);
		cy.focused().type("Ana Reis, p. 3");
		cy.get(COMPOSER).should("have.value", written);
		cy.contains(`${before.length}/1000 caracteres`).should("be.visible");

		cy.contains("button", "Publicar comentário").click();
		cy.get(`${PANEL} ${QUOTE}`).should("contain", "Esperar também é confiar.");
		cy.get(`${PANEL} ${QUOTE} ${SOURCE}`).should("contain", "Ana Reis, p. 3");
		storedTexts().should("deep.equal", [written]);
	});

	it("inserts at the caret when editing in the reader", () => {
		const first = "Primeira frase.";
		const text = `${first} ${PROSE}`;
		const written = `${first} [Fonte: Atlas Inventado] ${PROSE}`;

		seedComment(text).then(({ id }) => {
			visit("/verses/gn/1");
			openVerse(1);
			editFromReader(id);
		});
		caretAt(`${PANEL} form textarea`, first.length);
		cy.get(INSERT).click();
		cy.focused().type("Atlas Inventado");
		cy.get(`${PANEL} form textarea`).should("have.value", written);
		cy.contains("button", "Salvar").click();

		cy.get(`${PANEL} ${SOURCE}`).should("contain", "Atlas Inventado");
		storedTexts().should("deep.equal", [written]);
	});

	it("inserts at the end, or at the caret, in the profile's edit window", () => {
		const first = "Primeira frase.";
		const text = `${first} ${PROSE}`;
		const written = `${first} [Fonte: Notas] ${PROSE} [Fonte: Atlas]`;

		seedComment(text);
		visit("/profile?tab=comments");
		cy.contains("button", "Editar").click();
		// Never focused yet: the caret the browser reports means nothing.
		cy.get(INSERT).click();
		cy.focused().should("have.id", "new-comment-text").type("Atlas");
		caretAt("#new-comment-text", first.length);
		cy.get(INSERT).click();
		cy.focused().type("Notas");
		cy.get("#new-comment-text").should("have.value", written);
		cy.contains("button", "Enviar").click();

		cy.contains("Comentário editado!").should("be.visible");
		storedTexts().should("deep.equal", [written]);
	});
});

describe("The length limit", () => {
	const MARKER = "[Fonte: Obra Inventada]";
	/** Exactly 1000 counted characters, and more as typed. */
	const FULL = "a".repeat(1000) + MARKER;

	beforeEach(() => {
		cy.loginAs(users.alice.email, users.alice.password);
	});

	it("counts the markers for the minimum and not for the maximum", () => {
		visit("/verses/gn/1");
		openVerse(1);
		cy.contains("button", "Comentar").click();

		fill(COMPOSER, "b".repeat(199 - MARKER.length) + MARKER);
		cy.contains("199/200 caracteres").should("be.visible");
		cy.contains("button", "Publicar comentário").should("be.disabled");

		fill(COMPOSER, "b".repeat(200 - MARKER.length) + MARKER);
		cy.contains(`${200 - MARKER.length}/1000 caracteres`).should("be.visible");
		cy.contains("button", "Publicar comentário").should("not.be.disabled");

		fill(COMPOSER, `b${FULL}`);
		cy.contains("1001/1000 caracteres").should("be.visible");
		cy.contains("button", "Publicar comentário").should("be.disabled");

		fill(COMPOSER, FULL);
		cy.contains("1000/1000 caracteres").should("be.visible");
		cy.contains("button", "Publicar comentário").click();
		cy.contains("Comentário publicado!").should("be.visible");
		storedTexts().should("deep.equal", [FULL]);
	});

	it("saves an edit that is over 1000 only because of its source", () => {
		const edited = `c${FULL.slice(1)}`;

		seedComment(FULL).then(({ id }) => {
			visit("/verses/gn/1");
			openVerse(1);
			editFromReader(id);
		});
		fill(`${PANEL} form textarea`, `c${FULL}`);
		cy.contains("button", "Salvar").should("be.disabled");
		fill(`${PANEL} form textarea`, edited);
		cy.contains("1000/1000 caracteres").should("be.visible");
		cy.contains("button", "Salvar").click();

		cy.contains("Comentário editado!").should("be.visible");
		storedTexts().should("deep.equal", [edited]);
	});

	it("is enforced by the server too", () => {
		cy.request("/api/books/gn/verses/1").then((res) => {
			const verseId = res.body[0]._id as string;
			cy.request({
				method: "POST",
				url: `/api/comments/${verseId}`,
				body: { text: `b${FULL}`, tags: [] },
				failOnStatusCode: false,
			}).then((refused) => {
				expect(refused.status).to.eq(400);
				expect(refused.body.error).to.contain("as fontes não contam");
			});
			cy.request("POST", `/api/comments/${verseId}`, { text: FULL, tags: [] })
				.its("status")
				.should("eq", 201);
		});
	});
});

describe("Sources in a discussion", () => {
	const TEXT = `${QUOTED_PASSAGE}\n[Fonte: Ana Reis, Quietude, p. 3]\n\n${PROSE} ${PROSE}`;
	const start = TEXT.indexOf("sem pressa");
	const end = TEXT.indexOf("Quietude");
	const selected = TEXT.slice(start, end);

	it("keeps the excerpt chosen across a source", () => {
		cy.loginAs(users.alice.email, users.alice.password);
		seedComment(TEXT).then(({ id }) => {
			visit(`/discussion/gn/new?commentId=${id}`);
		});

		cy.get('[data-testid="create-discussion-comment"]')
			.should("have.text", TEXT)
			.then(($comment) => {
				const doc = $comment[0].ownerDocument;
				const range = doc.createRange();
				range.setStart($comment[0].firstChild as Node, start);
				range.setEnd($comment[0].firstChild as Node, end);
				doc.getSelection()?.removeAllRanges();
				doc.getSelection()?.addRange(range);
			});
		cy.get('[data-testid="highlight-btn"]').click();
		cy.get('[data-testid="discussion-title-input"]').type("Sobre a espera");
		cy.get('[data-testid="discussion-body-input"]').type("O que ensina?");
		cy.get('[data-testid="submit-discussion"]').click();
		cy.location("pathname").should("match", /^\/discussion\/gn\/[0-9a-f]{24}$/);

		cy.get('[data-testid="discussion-quote"]').should("have.text", TEXT);
		cy.get('[data-testid="discussion-quote"] mark').should(($marks) => {
			expect([...$marks].map((mark) => mark.textContent).join("")).to.eq(
				selected,
			);
		});
		// Flat while collapsed, with the bar once the comment is opened.
		cy.get(`[data-testid="discussion-quote"] ${QUOTE}`).should(
			"have.css",
			"display",
			"inline",
		);
		cy.contains("button", "Ver mais").click();
		cy.get(`[data-testid="discussion-quote"] ${QUOTE}`).should(
			"have.css",
			"display",
			"block",
		);
	});
});

describe("Sources in a clamped preview", () => {
	const TEXT = [
		`"${"Uma citação inventada e comprida para encher a prévia. ".repeat(4).trim()}"`,
		"[Fonte: Ana Reis, Quietude, p. 3]",
		"",
		PROSE,
		"[Fonte: Atlas Inventado]",
	].join("\n");

	[
		["my comments", "/profile?tab=comments", "line-clamp-2", 2],
		["the feed", "/home", "line-clamp-4", 4],
	].forEach(([screen, path, clamp, lines]) => {
		it(`runs inline in ${String(screen)}`, () => {
			cy.loginAs(users.alice.email, users.alice.password);
			seedComment(TEXT);
			visit(String(path));

			cy.contains(`p.${String(clamp)}`, "Uma citação inventada").should(
				($preview) => {
					const preview = $preview[0];
					const style = getComputedStyle(preview);
					expect(preview.clientHeight).to.be.at.most(
						parseFloat(style.lineHeight) * Number(lines) + 1,
					);
					expect(preview.scrollTop).to.equal(0);

					const flat = preview.querySelectorAll(`${QUOTE}, ${SOURCE}`);
					expect(flat.length).to.equal(3);
					flat.forEach((element) => {
						const computed = getComputedStyle(element);
						expect(computed.display).to.equal("inline");
						expect(computed.borderLeftWidth).to.equal("0px");
					});
					// The comment starts on the first line.
					const quote = flat[0].getClientRects()[0];
					expect(
						quote.top - preview.getBoundingClientRect().top,
					).to.be.lessThan(parseFloat(style.lineHeight));
				},
			);
		});
	});
});
