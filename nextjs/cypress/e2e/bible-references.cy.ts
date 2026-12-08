/// <reference types="cypress" />
/**
 * Bible references written inside a comment become links to the passage,
 * wherever the comment is shown. In the reader, a verse of the open chapter
 * switches the panel in place; anything else navigates and highlights it.
 */

import users from "../fixtures/users.json";
import bookFixture from "../fixtures/book-gn.json";

const ON_VERSE_1 =
	"Compare com o v. 2 e depois leia Gn 2:1. A nota está na p. 860 do livro.";
const ON_VERSE_2 =
	"Aqui estamos no segundo versículo: o v. 2 continua em Gn 2:25 mais adiante.";

const VERSE_2_TEXT = bookFixture.verses[1].text;

// Long enough that verse 25 is off screen until something scrolls to it.
const chapterTwo = Array.from({ length: 30 }, (_, index) => ({
	abbrev: "gn",
	chapter: 2,
	verseNumber: index + 1,
	text: `Versículo de teste do segundo capítulo, de número ${index + 1}.`,
	reference: `Gn 2:${index + 1}`,
}));

const PANEL = '[data-testid="comments-sidebar"]';
const LINK = '[data-testid="bible-ref"]';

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

function clickReference(label: string) {
	cy.contains(`${PANEL} ${LINK}`, label).click();
}

function verseShouldBeHighlightedOnScreen(verseNumber: number) {
	cy.get(`li#${verseNumber}`).should("have.attr", "data-focused", "true");
	cy.get(`li#${verseNumber}`).should(($verse) => {
		const { top, bottom } = $verse[0].getBoundingClientRect();
		const viewport = $verse[0].ownerDocument.defaultView?.innerHeight ?? 0;
		expect(top, "verse top, below the header").to.be.greaterThan(60);
		expect(bottom, "verse bottom, above the fold").to.be.lessThan(viewport);
	});
}

function seedComment(verseNumber: number, text: string, chapter = 1) {
	return cy.task<{ id: string }>("db:seedComment", {
		username: "alice",
		abbrev: "gn",
		chapter,
		verseNumber,
		bookReference: `Gn ${chapter}:${verseNumber}`,
		text,
		tags: ["devocional"],
	});
}

function seedBook() {
	cy.resetDb();
	cy.seedDb({
		users: [users.alice],
		books: [bookFixture.book],
		verses: [...bookFixture.verses, ...chapterTwo],
		communities: [{ slug: "leitores", name: "Leitores", createdBy: "alice" }],
		communityMemberships: [
			{ username: "alice", communitySlug: "leitores", status: "approved" },
		],
	});
}

describe("Bible references inside comments", () => {
	beforeEach(() => {
		seedBook();
		seedComment(1, ON_VERSE_1).as("first");
		seedComment(2, ON_VERSE_2);
	});

	it("links the references and leaves the page number alone", () => {
		visit("/verses/gn/1");
		openVerse(1);

		cy.contains(`${PANEL} p`, "Compare com").should("have.text", ON_VERSE_1);
		cy.get(`${PANEL} ${LINK}`).should("have.length", 2);
		cy.contains(`${PANEL} ${LINK}`, "v. 2")
			.should("have.attr", "href", "/verses/gn/1#2")
			.and("have.attr", "title", "Gn 1:2");
		cy.contains(`${PANEL} ${LINK}`, "Gn 2:1").should(
			"have.attr",
			"href",
			"/verses/gn/2#1",
		);
		cy.get(`${PANEL} ${LINK}`).should("not.contain", "860");
	});

	it("switches the panel to a verse of the same chapter without leaving", () => {
		visit("/verses/gn/1");
		cy.window().then((win) => {
			Object.assign(win, { sameDocument: true });
		});
		openVerse(1);

		clickReference("v. 2");
		cy.get(PANEL)
			.should("contain", "Gn 1:2")
			.and("contain", "segundo versículo");
		cy.location("pathname").should("eq", "/verses/gn/1");
		cy.window().should("have.property", "sameDocument", true);
		// Beside the text on a wide screen, so the quote would be noise.
		cy.get('[data-testid="referenced-verse"]').should("not.be.visible");

		// Pointing at the verse already open must not toggle the panel shut.
		clickReference("v. 2");
		cy.get(PANEL).should("be.visible").and("contain", "Gn 1:2");

		// The panel still owns exactly one history entry.
		cy.go("back");
		cy.get(PANEL).should("not.exist");
		cy.location("pathname").should("eq", "/verses/gn/1");
	});

	it("opens another chapter with the target verse on screen and highlighted", () => {
		visit("/verses/gn/1");
		openVerse(2);

		clickReference("Gn 2:25");
		cy.location("pathname").should("eq", "/verses/gn/2");
		cy.location("hash").should("eq", "#25");
		cy.get(PANEL).should("not.exist");
		verseShouldBeHighlightedOnScreen(25);
		// The highlight is a pointer, not a selection.
		cy.get("li#25").should("not.have.attr", "data-focused");

		cy.go("back");
		cy.location("pathname").should("eq", "/verses/gn/1");
		cy.get("li#1").should("be.visible");
	});

	it("highlights the first verse too when the reference points at it", () => {
		visit("/verses/gn/1");
		openVerse(1);

		clickReference("Gn 2:1");
		cy.location("pathname").should("eq", "/verses/gn/2");
		cy.location("hash").should("eq", "#1");
		verseShouldBeHighlightedOnScreen(1);
	});

	it("highlights the verse of a direct link", () => {
		visit("/verses/gn/2#25");
		verseShouldBeHighlightedOnScreen(25);
	});

	it("shows the verse text in the panel on a phone", () => {
		cy.viewport(375, 812);
		visit("/verses/gn/1");
		openVerse(1);

		clickReference("v. 2");
		cy.get('[data-testid="referenced-verse"]')
			.should("be.visible")
			.and("contain", VERSE_2_TEXT);

		// Choosing a verse from the text itself needs no reminder of it.
		cy.get('[aria-label="Fechar comentários"]').click();
		cy.get(PANEL).should("not.exist");
		openVerse(2);
		cy.get('[data-testid="referenced-verse"]').should("not.exist");

		clickReference("Gn 2:25");
		cy.location("pathname").should("eq", "/verses/gn/2");
		verseShouldBeHighlightedOnScreen(25);
	});

	it("links references on the other screens that show the comment", function () {
		const commentId = (this.first as { id: string }).id;
		const toVerseTwo = `${LINK}[href="/verses/gn/1#2"]`;

		visit("/");
		cy.get(`[data-tour="landing-daily-verse"] ${LINK}`).should("exist");

		cy.loginAs(users.alice.email, users.alice.password);

		visit("/home");
		cy.get(toVerseTwo).should("be.visible");

		visit("/profile?tab=comments");
		cy.get(toVerseTwo).should("be.visible");

		visit("/u/alice");
		cy.get('[data-testid="public-profile-tab-comments"]').click();
		cy.get(`[data-testid="public-profile-comments"] ${toVerseTwo}`).should(
			"be.visible",
		);

		visit("/communities/leitores");
		cy.get(`[data-testid="community-comment-${commentId}"]`).within(() => {
			cy.get(toVerseTwo).should("be.visible");
			cy.contains("a", "Gn 1:1").should(
				"have.attr",
				"href",
				`/verses/gn/1?c=${commentId}#1`,
			);
		});

		visit(`/discussion/gn/comment/${commentId}`);
		cy.get('[data-testid="comment-snapshot"]')
			.should("have.text", ON_VERSE_1)
			.find(LINK)
			.should("have.length", 2);

		// A highlighted excerpt keeps working around and across a link.
		const start = ON_VERSE_1.indexOf("o v. 2");
		const end = ON_VERSE_1.indexOf(" e depois");
		cy.request("POST", "/api/discussion/gn", {
			commentId,
			title: "Sobre o segundo versículo",
			body: "O que muda no versículo seguinte?",
			quoteStart: start,
			quoteEnd: end,
		}).then((res) => {
			visit(`/discussion/gn/${res.body._id}`);
		});
		cy.get('[data-testid="discussion-quote"]').should("have.text", ON_VERSE_1);
		cy.get('[data-testid="discussion-quote"] mark')
			.should("have.length", 1)
			.and("have.text", "o v. 2")
			.find(toVerseTwo)
			.should("exist");
	});
});

describe("Following a reference to the open chapter", () => {
	const CLOSE = '[aria-label="Fechar comentários"]';

	// The browser restores the old scroll position after the panel's history
	// entry is popped, so give that a moment before looking.
	const settle = () => cy.wait(500);

	beforeEach(() => {
		seedBook();
		seedComment(1, "O mesmo assunto volta no v. 25 deste capítulo.", 2);
		seedComment(25, "Releia o capítulo 2 desde o começo.", 2);
	});

	[
		["the close button", () => cy.get(CLOSE).click()],
		["Escape", () => cy.get("body").type("{esc}")],
		["the browser's Back", () => cy.go("back")],
	].forEach(([way, close]) => {
		it(`stays at the cited verse after closing with ${way as string}`, () => {
			visit("/verses/gn/2");
			openVerse(1);
			clickReference("v. 25");
			cy.get(PANEL).should("contain", "Gn 2:25");

			(close as () => void)();
			cy.get(PANEL).should("not.exist");
			settle();
			cy.get("li#25").should(($verse) => {
				const { top, bottom } = $verse[0].getBoundingClientRect();
				const viewport = $verse[0].ownerDocument.defaultView?.innerHeight ?? 0;
				expect(top, "verse top").to.be.greaterThan(0);
				expect(bottom, "verse bottom").to.be.lessThan(viewport);
			});
		});
	});

	it("closes the panel and goes to the top for a reference with no verse", () => {
		visit("/verses/gn/1");
		visit("/verses/gn/2");
		openVerse(25);
		cy.window().its("scrollY").should("be.greaterThan", 200);

		clickReference("capítulo 2");
		cy.get(PANEL).should("not.exist");
		cy.location("pathname").should("eq", "/verses/gn/2");
		settle();
		cy.window().its("scrollY").should("eq", 0);

		// The panel's history entry is gone too: one Back leaves the chapter.
		cy.go("back");
		cy.location("pathname").should("eq", "/verses/gn/1");
	});

	it("keeps keyboard focus inside the panel", () => {
		visit("/verses/gn/2");
		openVerse(1);

		cy.contains(`${PANEL} ${LINK}`, "v. 25").focus().click();
		cy.get(PANEL).should("contain", "Releia o");
		cy.document().should((doc) => {
			expect(doc.activeElement?.closest(PANEL), "focused panel").to.not.equal(
				null,
			);
		});
	});
});

describe("References inside a clamped preview", () => {
	// Long enough that the link at the end is far below every preview's clamp.
	const LONG = [
		...Array.from(
			{ length: 14 },
			(_, index) =>
				`Linha ${index + 1} de um texto comprido, escrito apenas para este teste.`,
		),
		"Por fim, compare com o v. 2 aqui.",
	].join("\n");

	function previewKeepsItsStart(scope = "body") {
		cy.get(`${scope} ${LINK}`)
			.focus()
			.should(($link) => {
				const preview = $link[0].closest(
					'[class*="line-clamp-"]',
				) as HTMLElement;
				expect(preview.scrollTop, "preview scroll").to.equal(0);
				expect(
					$link[0].getBoundingClientRect().top,
					"link still below the clamp",
				).to.be.at.least(preview.getBoundingClientRect().bottom);
			});
	}

	beforeEach(() => {
		seedBook();
		seedComment(1, LONG).as("long");
	});

	it("keeps its start on the landing page", () => {
		visit("/");
		previewKeepsItsStart('[data-tour="landing-daily-verse"]');
	});

	[
		["the feed", "/home"],
		["my comments", "/profile?tab=comments"],
		["my favorites", "/profile?tab=favorites"],
		["a community", "/communities/leitores"],
	].forEach(([screen, path]) => {
		it(`keeps its start in ${screen}`, function () {
			const commentId = (this.long as { id: string }).id;
			cy.loginAs(users.alice.email, users.alice.password);
			cy.request("PATCH", `/api/comments/${commentId}`, { action: "like" });

			visit(path);
			previewKeepsItsStart();
		});
	});

	it("keeps its start in a discussion's collapsed quote", function () {
		const commentId = (this.long as { id: string }).id;
		cy.loginAs(users.alice.email, users.alice.password);
		cy.request("POST", "/api/discussion/gn", {
			commentId,
			title: "Sobre a última linha",
			body: "O que o final acrescenta?",
			quoteStart: 0,
			quoteEnd: 7,
		}).then((res) => {
			visit(`/discussion/gn/${res.body._id}`);
		});
		previewKeepsItsStart('[data-testid="discussion-quote"]');
	});
});
