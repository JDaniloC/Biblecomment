/// <reference types="cypress" />
/** The 404 page, also where Next renders it without the root layout. */
import users from "../fixtures/users.json";

// Next's own client never sends a server action url-encoded. Next 15.5 answers
// one with not-found.tsx and no root layout, so none of its providers exist.
function postUrlEncodedAction(path: string) {
	return cy.request({
		method: "POST",
		url: path,
		headers: {
			"Next-Action": "x",
			"Content-Type": "application/x-www-form-urlencoded",
		},
		body: "a=1",
		failOnStatusCode: false,
	});
}

function expectNotFound(path: string) {
	postUrlEncodedAction(path).then((res) => {
		expect(res.status).to.eq(404);
		expect(res.body).to.include('data-testid="not-found-card"');
	});
}

describe("404 page", () => {
	beforeEach(() => {
		cy.resetDb();
		cy.seedDb({ users: [users.alice] });
	});

	it("keeps the header, and its books button still opens the books", () => {
		// The button is server-rendered, so a click before hydration is lost. The
		// session is only asked for once the page has hydrated.
		cy.intercept("GET", "/api/auth/session").as("session");
		cy.visit("/nao-existe", { failOnStatusCode: false });
		cy.get('[data-testid="not-found-card"]').should("be.visible");
		cy.wait("@session");

		cy.get('[data-testid="header-books-button"]').click();
		cy.get('[data-testid="book-navigator"]').should("be.visible");
	});

	it("answers a url-encoded server action with the 404, not a server error", () => {
		expectNotFound("/");
	});

	it("does the same for someone signed in", () => {
		cy.loginAs(users.alice.email, users.alice.password);
		expectNotFound("/home");
	});
});
