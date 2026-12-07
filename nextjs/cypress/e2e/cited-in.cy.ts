/// <reference types="cypress" />
/**
 * "Citado em N comentários": under a verse's own comments, the comments written
 * elsewhere that cite it.
 *
 * The audio test needs NEXT_PUBLIC_AUDIO_BASE_URL=https://audio.test at build
 * time, like audio-player.cy.ts.
 */

import users from "../fixtures/users.json";
import bookFixture from "../fixtures/book-gn.json";

// Invented sentences: nothing here comes from a real comment.
const FROM_CHAPTER_3 =
	"Como já vimos em Gn 1:2, a terra ainda não tinha forma.";
const FROM_VERSE_1 = "O v. 2 completa a frase de abertura.";
const FROM_OVERVIEW = "A abertura (vv. 1-3) prepara o resto do capítulo.";
const OWN = "O v. 2 descreve o cenário antes da luz.";
const HIDDEN = "Este texto oculto também cita Gn 1:2.";
const TOO_LONG_A_RANGE = "Leia Gn 1:1-11 antes de continuar.";

const PANEL = '[data-testid="comments-sidebar"]';
const SECTION = '[data-testid="cited-in"]';
const SUMMARY = `${SECTION} summary`;
const ITEM = '[data-testid="citation"]';
const LIST = '[aria-label="Lista de comentários"]';

const chapterThree = Array.from({ length: 4 }, (_, index) => ({
	abbrev: "gn",
	chapter: 3,
	verseNumber: index + 1,
	text: `Versículo de teste do terceiro capítulo, de número ${index + 1}.`,
	reference: `Gn 3:${index + 1}`,
}));

const TOURS = JSON.stringify([
	"chapter-v1",
	"home-v1",
	"communities-v1",
	"discussions-v1",
	"profile-v1",
]);

function visit(path: string) {
	cy.visit(path, {
		onBeforeLoad(win) {
			win.localStorage.setItem("tutorialsCompleted", TOURS);
		},
	});
}

function openVerse(verseNumber: number) {
	cy.get(`li#${verseNumber} button`).first().click();
	cy.get(PANEL).should("be.visible");
}

function openSection(title = "Citado em 3 comentários") {
	cy.contains(SUMMARY, title).click();
	cy.get(SECTION).should("have.attr", "open");
}

function follow(label: string) {
	cy.contains(`${ITEM} a`, label).click();
}

function seedComment(
	username: string,
	chapter: number,
	verseNumber: number,
	text: string,
	extra: { onTitle?: boolean; hiddenReason?: "moderator"; day?: number } = {},
) {
	const { day = 1, ...flags } = extra;
	return cy.task<{ id: string }>("db:seedComment", {
		username,
		abbrev: "gn",
		chapter,
		verseNumber,
		bookReference: `Gn ${chapter}:${verseNumber}`,
		text,
		tags: ["devocional"],
		createdAt: `2026-03-0${day}T12:00:00Z`,
		...flags,
	});
}

describe("Comments that cite a verse", () => {
	beforeEach(() => {
		cy.resetDb();
		cy.seedDb({
			users: [users.alice, users.bob],
			books: [bookFixture.book],
			verses: [...bookFixture.verses, ...chapterThree],
		});
		seedComment("bob", 3, 1, FROM_CHAPTER_3, { day: 6 }).as("chapter3");
		seedComment("alice", 1, 1, FROM_VERSE_1, { day: 5 });
		seedComment("bob", 1, 1, FROM_OVERVIEW, { onTitle: true, day: 4 }).as(
			"overview",
		);
		seedComment("alice", 1, 2, OWN, { day: 3 });
		seedComment("bob", 3, 1, HIDDEN, { hiddenReason: "moderator", day: 2 });
		seedComment("bob", 3, 1, TOO_LONG_A_RANGE, { day: 1 });
	});

	it("draws each one as a card, like the comments, on a coloured page too", () => {
		cy.visit("/verses/gn/1", {
			onBeforeLoad(win) {
				win.localStorage.setItem("tutorialsCompleted", TOURS);
				win.localStorage.setItem("bc:reading", '{"paper":"sepia"}');
			},
		});
		openVerse(2);
		openSection();

		cy.get(ITEM)
			.first()
			.should("have.css", "background-color", "rgb(248, 238, 217)")
			.and("have.css", "border-top-color", "rgb(100, 116, 139)")
			.and("have.css", "border-left-width", "4px")
			.and("have.css", "box-shadow")
			.and("not.eq", "none");
	});

	it("lists them under the verse's own comments, closed until asked", () => {
		visit("/verses/gn/1");
		openVerse(2);

		cy.contains(`${PANEL} p`, OWN).should("be.visible");
		cy.contains(SUMMARY, "Citado em 3 comentários").should("be.visible");
		cy.get(SECTION).should("not.have.attr", "open");
		cy.get(ITEM).should("not.be.visible");

		openSection();
		cy.get(ITEM).should("have.length", 3);
		cy.get(ITEM)
			.eq(0)
			.within(() => {
				cy.contains("a", "Gn 3:1").should(
					"have.attr",
					"href",
					"/verses/gn/3#1",
				);
				cy.contains("a", "bob").should("have.attr", "href", "/u/bob");
				cy.get("p").should("have.text", FROM_CHAPTER_3);
				cy.get("mark").should("have.text", "Gn 1:2");
			});
		cy.get(ITEM)
			.eq(1)
			.within(() => {
				cy.contains("a", "Gn 1:1").should(
					"have.attr",
					"href",
					"/verses/gn/1#1",
				);
				cy.contains("a", "alice");
				cy.get("mark").should("have.text", "v. 2");
			});
		cy.get(ITEM)
			.eq(2)
			.within(() => {
				cy.contains("a", "Gn 1 · visão geral").should(
					"have.attr",
					"href",
					"/verses/gn/1",
				);
				cy.get("mark").should("have.text", "vv. 1-3");
			});
		cy.get(SECTION)
			.should("not.contain", "oculto")
			.and("not.contain", TOO_LONG_A_RANGE)
			.and("not.contain", OWN)
			.find('[data-testid="bible-ref"]')
			.should("not.exist");

		// The verse's own list and its counter are what they were.
		cy.get(`${LIST} [data-testid="comment-discuss"]`).should("have.length", 1);
		cy.contains(`${PANEL} span`, /^1$/).should("be.visible");
	});

	it("follows the empty state of a verse with no comments of its own", () => {
		visit("/verses/gn/1");
		openVerse(3);

		cy.get(PANEL).should("contain", "Nenhum comentário ainda.");
		openSection("Citado em 1 comentário");
		cy.get(ITEM).should("have.length", 1).and("contain", "visão geral");
	});

	it("shows nothing at all on a verse that nobody cites", () => {
		cy.intercept("GET", "/api/comments/citing/gn/3/2").as("citing");
		visit("/verses/gn/3");
		openVerse(2);

		cy.wait("@citing")
			.its("response.body")
			.should("deep.equal", { citations: [] });
		cy.get(PANEL).should("contain", "Nenhum comentário ainda.");
		cy.get(SECTION).should("not.exist");
	});

	it("goes to the verse of another chapter", () => {
		visit("/verses/gn/1");
		openVerse(2);
		openSection();

		follow("Gn 3:1");
		cy.location("pathname").should("eq", "/verses/gn/3");
		cy.location("hash").should("eq", "#1");
		cy.get("li#1").should("have.attr", "data-focused", "true");
		cy.get(PANEL).should("not.exist");
	});

	it("switches the panel in place for a verse and the overview of this chapter", () => {
		visit("/verses/gn/1");
		cy.window().then((win) => {
			Object.assign(win, { sameDocument: true });
		});
		openVerse(2);
		openSection();

		follow("Gn 1:1");
		cy.get(PANEL).should("contain", "Gn 1:1").and("contain", FROM_VERSE_1);
		cy.focused().should("have.attr", "aria-label", "Lista de comentários");
		// Another verse starts closed. The overview is stored under verse 1 without
		// being one of its comments.
		cy.contains(SUMMARY, "Citado em 1 comentário").should("be.visible");
		cy.get(SECTION).should("not.have.attr", "open");

		openSection("Citado em 1 comentário");
		follow("visão geral");
		cy.get(PANEL).should("contain", "Gênesis 1").and("contain", FROM_OVERVIEW);
		cy.focused().should("have.attr", "aria-label", "Lista de comentários");
		cy.get(SECTION).should("not.exist");
		cy.location("pathname").should("eq", "/verses/gn/1");
		cy.window().should("have.property", "sameDocument", true);

		// The panel still owns exactly one history entry.
		cy.go("back");
		cy.get(PANEL).should("not.exist");
		cy.location("pathname").should("eq", "/verses/gn/1");
	});

	it("leaves the comments alone when the lookup fails", () => {
		cy.intercept("GET", "/api/comments/citing/gn/1/2", {
			statusCode: 500,
			body: { error: "falha de teste" },
		}).as("citing");
		visit("/verses/gn/1");
		openVerse(2);

		cy.wait("@citing");
		cy.contains(`${PANEL} p`, OWN).should("be.visible");
		cy.get(SECTION).should("not.exist");
		cy.get(".toast").should("not.exist");
	});

	it("does not hold the comments back, nor follow the reader to another verse", () => {
		cy.intercept("GET", "/api/comments/citing/gn/1/2", (req) => {
			req.continue((res) => {
				res.setDelay(3000);
			});
		}).as("lateAnswer");
		visit("/verses/gn/1");
		openVerse(2);

		cy.contains(`${PANEL} p`, OWN).should("be.visible");
		cy.get(SECTION).should("not.exist");

		// The late answer for verse 2 must not show up under verse 3.
		openVerse(3);
		cy.wait("@lateAnswer", { timeout: 10000 });
		cy.contains(SUMMARY, "Citado em 1 comentário").should("be.visible");
		cy.contains(SUMMARY, "Citado em 3").should("not.exist");
	});

	it("drops a comment as soon as it is edited or deleted", function () {
		const fromChapter3 = (this.chapter3 as { id: string }).id;
		const overview = (this.overview as { id: string }).id;
		visit("/verses/gn/1");
		openVerse(2);
		cy.contains(SUMMARY, "Citado em 3 comentários").should("be.visible");

		cy.loginAs(users.bob.email, users.bob.password);
		cy.request("PATCH", `/api/comments/${fromChapter3}`, {
			text: "Um texto reescrito, agora sem a citação.",
		});
		visit("/verses/gn/1");
		openVerse(2);
		openSection("Citado em 2 comentários");
		cy.get(SECTION).should("not.contain", "Gn 3:1");

		cy.request("DELETE", `/api/comments/${overview}`);
		visit("/verses/gn/1");
		openVerse(2);
		openSection("Citado em 1 comentário");
		cy.get(SECTION).should("not.contain", "visão geral");
	});

	it("opens and follows an item on a phone", () => {
		cy.viewport(375, 812);
		visit("/verses/gn/1");
		openVerse(2);
		openSection();

		cy.get(ITEM).should("have.length", 3).first().should("be.visible");
		cy.get(LIST).should(($list) => {
			expect($list[0].scrollWidth, "no sideways scroll").to.be.at.most(
				$list[0].clientWidth,
			);
		});

		follow("Gn 3:1");
		cy.location("pathname").should("eq", "/verses/gn/3");
		cy.get("li#1").should("have.attr", "data-focused", "true");
	});

	it("fits a narrow phone with large text, whatever the author's name", () => {
		// As long as a username can be.
		const longName = "leitora_de_exemplo_com_um_nome_enorme_40";
		seedComment(longName, 3, 2, "Outra nota de teste sobre Gn 1:2.", {
			day: 8,
		});

		cy.viewport(320, 640);
		cy.visit("/verses/gn/1", {
			onBeforeLoad(win) {
				win.localStorage.setItem("tutorialsCompleted", TOURS);
				win.localStorage.setItem("bc-text-scale", "1.4");
			},
		});
		openVerse(2);
		openSection("Citado em 4 comentários");

		cy.contains(`${ITEM} a`, longName);
		cy.get(LIST).should(($list) => {
			expect($list[0].scrollWidth, "no sideways scroll").to.be.at.most(
				$list[0].clientWidth,
			);
		});
		// Both links of an item are big enough to tap.
		cy.get(`${ITEM} a`).each(($link) => {
			expect($link[0].offsetHeight, $link.text()).to.be.at.least(24);
		});
	});

	it("shows the whole focus ring of its title", () => {
		visit("/verses/gn/1");
		openVerse(2);

		// The row is as wide as the scrolling panel, which clips what sticks out.
		// cy.focus() does not take a <summary>, which the keyboard does reach.
		cy.get(SUMMARY)
			.then(($summary) => $summary[0].focus())
			.should(($summary) => {
				const style = getComputedStyle($summary[0]);
				expect(style.outlineStyle).to.eq("solid");
				expect(parseFloat(style.outlineOffset), "drawn inwards").to.be.at.most(
					-parseFloat(style.outlineWidth),
				);
			});
	});

	it("stays reachable above the audio player", () => {
		const BASE = "https://audio.test";
		const VOICE = "pt-BR-AntonioNeural";
		cy.intercept("GET", `${BASE}/audio/lucas-clone/manifest.json`, {
			statusCode: 404,
			body: "",
		});
		cy.intercept("GET", `${BASE}/audio/${VOICE}/manifest.json`, {
			voiceId: VOICE,
			label: "Antonio",
			lang: "pt-BR",
			version: "v1.test",
			chapters: { gn: { "1": { durationMs: 1700, sizeBytes: 10 } } },
		});
		cy.intercept("GET", `${BASE}/audio/${VOICE}/gn/1.json`, {
			voiceId: VOICE,
			abbrev: "gn",
			chapter: 1,
			version: "v1.test",
			durationMs: 1700,
			verses: { "1": { startMs: 0, endMs: 1000 } },
		});
		cy.intercept("GET", `${BASE}/audio/${VOICE}/gn/1.mp3`, {
			statusCode: 200,
			headers: { "content-type": "audio/mpeg" },
			body: "x",
		});
		// Enough of its own comments for the section to sit at the very bottom.
		for (const day of [7, 8, 9]) {
			seedComment(
				"alice",
				1,
				2,
				`${"Uma nota de teste bem comprida. ".repeat(8)}${day}`,
				{
					day,
				},
			);
		}

		cy.viewport(375, 812);
		cy.visit("/verses/gn/1", {
			onBeforeLoad(win) {
				win.localStorage.setItem("tutorialsCompleted", TOURS);
				// Headless Electron never decodes the fake file.
				const media = win.HTMLMediaElement.prototype;
				Object.defineProperty(media, "paused", {
					writable: true,
					value: true,
					configurable: true,
				});
				const setPaused = (element: HTMLMediaElement, paused: boolean) =>
					Object.assign(element as unknown as { paused: boolean }, { paused });
				media.play = function play() {
					setPaused(this, false);
					return Promise.resolve();
				};
				media.pause = function pause() {
					setPaused(this, true);
				};
				media.load = function load() {
					this.dispatchEvent(new win.Event("loadedmetadata"));
				};
				win.addEventListener(
					"error",
					(event) => {
						if (event.target instanceof win.HTMLMediaElement) {
							event.stopImmediatePropagation();
						}
					},
					true,
				);
			},
		});
		cy.get('[data-testid="chapter-listen-bar-button"]').click();
		cy.get('[data-testid="mini-player"]').should("be.visible");
		// Paused, a tap on a verse opens its comments instead of seeking.
		cy.get('[data-testid="mini-player-toggle"]').click();
		cy.get('[data-testid="mini-player-toggle"]').should(
			"have.attr",
			"aria-label",
			"Tocar",
		);
		openVerse(2);
		cy.contains(SUMMARY, "Citado em 3 comentários").should("exist");

		const endsAbovePlayer = (selector: string) => {
			cy.get(LIST).scrollTo("bottom");
			cy.get(selector)
				.last()
				.should(($element) => {
					const player = $element[0].ownerDocument.querySelector(
						'[data-testid="mini-player"]',
					);
					expect($element[0].getBoundingClientRect().bottom).to.be.at.most(
						player?.getBoundingClientRect().top ?? 0,
					);
				});
		};

		endsAbovePlayer(SUMMARY);
		openSection();
		endsAbovePlayer(ITEM);
	});
});
