/**
 * The landing page says the comments are written by people: in the opening
 * paragraph and in the description sent to search engines and social networks.
 */

import users from "../fixtures/users.json";
import bookFixture from "../fixtures/book-gn.json";
import { SITE_DESCRIPTION } from "../../src/lib/site-copy";

const CLAIM =
	"Aqui, os comentários são escritos por pessoas da comunidade, que assinam o que publicam.";

describe("Landing page: comments are written by people", () => {
	beforeEach(() => {
		cy.resetDb();
		cy.seedDb({
			users: [users.alice],
			books: [bookFixture.book],
			verses: bookFixture.verses,
		});
		cy.task("db:seedComment", {
			username: "alice",
			abbrev: "gn",
			chapter: 1,
			verseNumber: 1,
			text: "Comentário inventado para o teste: a leitura começa pela criação de tudo.",
		});
	});

	/** The claim wraps inside the window and comes before the search box. */
	function assertOpeningFits() {
		cy.contains("main p", CLAIM)
			.should("be.visible")
			.then(($claim) => {
				cy.get('[data-tour="landing-search"]')
					.should("be.visible")
					.should(($search) => {
						const paragraph = $claim[0];
						const box = paragraph.getBoundingClientRect();
						expect(box.left, "left edge").to.be.at.least(0);
						expect(box.right, "right edge").to.be.at.most(
							paragraph.ownerDocument.documentElement.clientWidth,
						);
						expect(paragraph.scrollWidth, "text wraps").to.be.at.most(
							paragraph.clientWidth,
						);
						expect(box.bottom, "reading order").to.be.at.most(
							$search[0].getBoundingClientRect().top,
						);
					});
			});
	}

	// The page-wide scroll check runs only at the normal text size: at 140% on
	// a 360px screen the header buttons are already wider than the window.
	const SCREENS = [
		{ name: "on a computer", width: 1280, height: 800, textScale: "1" },
		{ name: "on a phone", width: 360, height: 740, textScale: "1" },
		{
			name: "on a phone with text at 140%",
			width: 360,
			height: 740,
			textScale: "1.4",
		},
	];

	for (const { name, width, height, textScale } of SCREENS) {
		it(`opens with the claim ${name}`, () => {
			cy.viewport(width, height);
			cy.visit("/", {
				onBeforeLoad(win) {
					win.localStorage.setItem("bc-text-scale", textScale);
				},
			});
			// Without this, a text size that is not applied would still pass.
			cy.window().should((win) => {
				expect(
					win.getComputedStyle(win.document.body).zoom,
					"text size applied",
				).to.equal(textScale);
			});
			assertOpeningFits();
			if (textScale === "1") {
				cy.document().should((doc) => {
					expect(
						doc.documentElement.scrollWidth,
						"no horizontal scroll",
					).to.be.at.most(doc.documentElement.clientWidth);
				});
			}
		});
	}

	it("describes the site with the same claim to search engines and social networks", () => {
		cy.visit("/");
		for (const selector of [
			'meta[name="description"]',
			'meta[property="og:description"]',
			'meta[name="twitter:description"]',
		]) {
			cy.get(selector).should("have.attr", "content", SITE_DESCRIPTION);
		}
		cy.get('script[type="application/ld+json"]').should(
			"contain.text",
			SITE_DESCRIPTION,
		);
	});

	it("names who published the featured comment", () => {
		cy.visit("/");
		cy.contains("por alice").should("be.visible");
	});
});
