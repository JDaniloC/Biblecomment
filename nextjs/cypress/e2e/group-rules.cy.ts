/**
 * What the server asks of who writes to a group, and what the page says about
 * it: a request to participate needs a confirmed e-mail, the creator stays in
 * the group, the creator and site moderators change its name and description,
 * and leaders take people out of it.
 */
const person = (username: string, moderator = false) => ({
	username,
	email: `${username}@cypress.test`,
	password: "senha-inventada-123",
	moderator,
});

/** Marta created the group; Noemi participates; Lia asked to participate. */
const marta = person("marta");
const noemi = person("noemi");
const lia = person("lia");
/** Has an account and has not confirmed the e-mail. */
const tito = { ...person("tito"), emailVerified: false };
/** Site moderator, not a participant. */
const rute = person("rute", true);

const GROUP = "vigias";
const PAGE = `/communities/${GROUP}`;
const API = `/api/communities/${GROUP}`;
const TOGGLE = '[data-testid="community-membership-toggle"]';
const NEEDS_EMAIL = '[data-testid="join-needs-email"]';
const COUNT = '[data-testid="community-member-count"]';

type Row = { userId: string; username: string };

const login = (who: { email: string; password: string }) =>
	cy.loginAs(who.email, who.password);

/** The account id behind a participant's name, as the leaders see it. */
const idOf = (username: string) =>
	cy
		.requestAs(marta, "GET", `${API}/members`)
		.then(
			(res) =>
				(res.body as { members: Row[] }).members.find(
					(row) => row.username === username,
				)?.userId,
		);

beforeEach(() => {
	cy.resetDb();
	cy.seedDb({
		users: [marta, noemi, lia, tito, rute],
		communities: [
			{
				slug: GROUP,
				name: "Vigias da Manhã",
				description: "Leitura antes do sol.",
				createdBy: marta.username,
				memberCount: 2,
			},
		],
		communityMemberships: [
			{
				username: marta.username,
				communitySlug: GROUP,
				status: "approved",
				role: "moderator",
			},
			{ username: noemi.username, communitySlug: GROUP, status: "approved" },
			{ username: lia.username, communitySlug: GROUP, status: "pending" },
		],
		communityFollows: [{ username: noemi.username, communitySlug: GROUP }],
	});
});

describe("Rules for writing to a group", () => {
	it("asking to participate waits for a confirmed e-mail", () => {
		login(tito);
		cy.visit(PAGE);
		// The reminder is drawn by the browser: the page answers to clicks.
		cy.get('[data-testid="email-verification-banner"]').should("be.visible");
		cy.get(NEEDS_EMAIL).should("not.exist");

		cy.get(TOGGLE).contains("button", "Pedir para participar").click();

		cy.get(NEEDS_EMAIL)
			.should("contain.text", "Verifique seu e-mail para participar.")
			.contains("a", "Verificar agora")
			.should("have.attr", "href", "/profile?verify=1");
		cy.get(TOGGLE).should("have.attr", "data-status", "none");
		cy.requestAs(marta, "GET", `${API}/requests`).then((res) => {
			const asked = (res.body as { requests: Row[] }).requests;
			expect(asked.map((row) => row.username)).to.deep.eq(["lia"]);
		});

		cy.get(NEEDS_EMAIL).contains("a", "Verificar agora").click();
		cy.location("pathname").should("eq", "/profile");
	});

	it("the creator stays in the group", () => {
		login(marta);
		cy.request({
			method: "DELETE",
			url: `${API}/join`,
			failOnStatusCode: false,
		}).then((res) => {
			expect(res.status).to.eq(403);
			expect(res.body.error).to.eq("Quem criou o grupo não pode sair dele.");
		});
		cy.request(API).its("body.isMember").should("eq", true);
		cy.request(API).its("body.community.memberCount").should("eq", 2);
	});

	it("someone waiting for approval is not yet a member", () => {
		login(lia);
		cy.request(API).its("body.isMember").should("eq", false);
	});

	it("the creator renames the group, and its address stays", () => {
		login(marta);
		cy.request("PATCH", API, {
			slug: "outro-endereco",
			name: "Sentinelas",
			description: "Leitura ao amanhecer.",
		})
			.its("body.community")
			.should("include", { slug: GROUP, name: "Sentinelas" })
			.and("not.have.property", "createdBy");

		cy.visit(PAGE);
		cy.get('[data-testid="community-name"]').should("have.text", "Sentinelas");
		cy.get("main").should("contain.text", "Leitura ao amanhecer.");
	});

	it("a participant cannot rename it or take people out", () => {
		idOf(marta.username).then((martaId) => {
			login(noemi);
			cy.request({
				method: "PATCH",
				url: API,
				body: { name: "Meu grupo", description: "" },
				failOnStatusCode: false,
			})
				.its("status")
				.should("eq", 403);
			cy.request({
				method: "DELETE",
				url: `${API}/members/${martaId}`,
				failOnStatusCode: false,
			})
				.its("status")
				.should("eq", 403);
		});
	});

	it("a site moderator takes a participant out, not the creator", () => {
		login(rute);
		idOf(marta.username).then((id) => {
			cy.request({
				method: "DELETE",
				url: `${API}/members/${id}`,
				failOnStatusCode: false,
			})
				.its("status")
				.should("eq", 409);
		});
		idOf(noemi.username).then((id) => {
			cy.request("DELETE", `${API}/members/${id}`);
		});

		cy.request(API)
			.its("body.community")
			.should("include", { memberCount: 1, followerCount: 0 });
		cy.visit(PAGE);
		cy.get(COUNT).should("have.text", "1");
		cy.leavePage();
		login(noemi);
		cy.request(`${API}/follow/me`).its("body.following").should("eq", false);
		cy.request(`${API}/membership/me`).its("body.status").should("eq", "none");
	});
});
