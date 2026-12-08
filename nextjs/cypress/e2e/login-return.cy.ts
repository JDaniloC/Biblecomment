/**
 * Where signing in leads: back to the page of this site named by the login
 * address, and to /home for anything else.
 */

import users from "../fixtures/users.json";

function signIn(email: string, password: string) {
	cy.get("input#login-email").type(email);
	cy.get("input#login-password").type(password);
	cy.get('button[type="submit"]').click();
}

const loginReturningTo = (value: string) =>
	`/login?callbackUrl=${encodeURIComponent(value)}`;

function shouldBeAt(pathname: string, search = "", hash = "") {
	cy.location("pathname", { timeout: 10000 }).should("eq", pathname);
	cy.location("search").should("eq", search);
	cy.location("hash").should("eq", hash);
}

describe("Return after signing in", () => {
	beforeEach(() => {
		cy.resetDb();
		cy.seedDb({ users: [users.alice] });
		// Answered here, so a run never leaves this machine.
		cy.intercept("http://outside.test/**", {
			statusCode: 200,
			headers: { "content-type": "text/html" },
			body: "<p>outside</p>",
		});
	});

	it("goes back to a page of this site, with its query and hash", () => {
		cy.visit(loginReturningTo("/help?origem=login#perguntas"));
		signIn(users.alice.email, users.alice.password);
		shouldBeAt("/help", "?origem=login", "#perguntas");
	});

	it("accepts the full address of a page of this site", () => {
		cy.visit(loginReturningTo(`${Cypress.config("baseUrl")}/help`));
		signIn(users.alice.email, users.alice.password);
		shouldBeAt("/help");
	});

	it("goes to /home for an address of another site", () => {
		cy.visit(loginReturningTo("http://outside.test/page"));
		signIn(users.alice.email, users.alice.password);
		shouldBeAt("/home");
	});

	it("goes to /home for what is not the address of a page", () => {
		cy.visit(loginReturningTo("javascript:void(0)")); // skipcq: JS-0087
		signIn(users.alice.email, users.alice.password);
		shouldBeAt("/home");
	});

	it("keeps the page to return to through registration", () => {
		const value = "/help?origem=cadastro#perguntas";
		cy.visit(`/register?callbackUrl=${encodeURIComponent(value)}`);
		cy.get("input#register-displayname").type("Pessoa Nova");
		cy.get("input#register-email").type("pessoa.nova@cypress.test");
		cy.get("input#register-password").type("fresh-secret-123");
		cy.get("input#register-consent").check();
		cy.get('button[type="submit"]').click();

		cy.location("pathname", { timeout: 10000 }).should("eq", "/login");
		cy.location("search").should(
			"eq",
			`?callbackUrl=${encodeURIComponent(value)}`,
		);
		signIn("pessoa.nova@cypress.test", "fresh-secret-123");
		shouldBeAt("/help", "?origem=cadastro", "#perguntas");
	});
});
