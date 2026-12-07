/// <reference types="cypress" />
/**
 * A browser told to block site data throws on the mere reading of
 * `localStorage` and `sessionStorage`. The site still has to open: what is
 * remembered on the device is lost, nothing else.
 */
import users from "../fixtures/users.json";
import bookFixture from "../fixtures/book-gn.json";

const BANNER = '[data-testid="email-verification-banner"]';

function blockStorage(win: Cypress.AUTWindow) {
	const refuse = () => {
		throw new win.DOMException("The operation is insecure.", "SecurityError");
	};
	Object.defineProperty(win, "localStorage", {
		configurable: true,
		get: refuse,
	});
	Object.defineProperty(win, "sessionStorage", {
		configurable: true,
		get: refuse,
	});
	win.indexedDB.open = refuse;
}

// The server's HTML looks fine either way: what breaks is the app starting. So
// wait until React has taken the page over and its first effects have run.
function open(path: string) {
	cy.visit(path, { onBeforeLoad: blockStorage });
	cy.get("#main-content").should(($main) => {
		const taken = Object.keys($main[0]).some((key) =>
			key.startsWith("__reactFiber"),
		);
		expect(taken, "hydrated").to.eq(true);
	});
	cy.wait(500);
	cy.get("#main-content").should("be.visible");
	cy.contains("Application error").should("not.exist");
}

describe("With the browser's storage blocked", () => {
	beforeEach(() => {
		cy.resetDb();
		cy.seedDb({
			users: [{ ...users.alice, emailVerified: false }],
			books: [bookFixture.book],
			verses: bookFixture.verses,
		});
	});

	it("opens for a visitor", () => {
		for (const path of [
			"/",
			"/home",
			"/verses/gn/1",
			"/discussions",
			"/search",
		]) {
			open(path);
		}
	});

	it("opens for an account still to be verified, whose reminder closes", () => {
		cy.loginAs(users.alice.email, users.alice.password);

		open("/verses/gn/1");
		cy.contains("h1", "Gênesis 1").should("be.visible");
		cy.get(BANNER).should("be.visible");
		cy.get(`${BANNER} button[aria-label="Dispensar"]`).click();
		cy.get(BANNER).should("not.exist");

		open("/home");
		cy.get(BANNER).should("be.visible");
	});

	it("opens the profile's settings, offline reading off", () => {
		cy.loginAs(users.alice.email, users.alice.password);

		open("/profile?tab=config");
		const offline = () => cy.get('[data-testid="offline-bible-switch"]');
		offline().should("have.attr", "aria-checked", "false");
		// There is nowhere to download to: it says so and stays off.
		offline().click();
		cy.contains("O navegador não deixou guardar neste aparelho.").should(
			"be.visible",
		);
		offline().should("have.attr", "aria-checked", "false");
		cy.contains("Application error").should("not.exist");
	});
});
