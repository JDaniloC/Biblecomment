/**
 * Who participates in a group, and who created it, is shown to its participants
 * and to site moderators. Everyone else sees how many participate. The authors
 * of the group's notes are shown to everyone.
 */
import bookFixture from "../fixtures/book-gn.json";

const TOURS = [
	"landing-v1",
	"chapter-v1",
	"home-v1",
	"communities-v1",
	"discussions-v1",
	"profile-v1",
	"search-v1",
	"community-detail-v1",
	"discussion-detail-v1",
	"help-v1",
	"public-profile-v1",
];

const person = (username: string, moderator = false) => ({
	username,
	email: `${username}@cypress.test`,
	password: "senha-inventada-123",
	moderator,
	tutorialsCompleted: TOURS,
});

/** Marta created the group; Noemi participates and wrote its only note. */
const marta = person("marta");
const noemi = person("noemi");
/** Davi follows the group without participating; Lia asked to participate. */
const davi = person("davi");
const lia = person("lia");
/** Site moderator, not a participant. */
const rute = person("rute", true);

const GROUP = "vigias";
const PAGE = `/communities/${GROUP}`;
const MEMBERS_API = `/api/communities/${GROUP}/members`;
const JOIN_API = `/api/communities/${GROUP}/join`;
const TOGGLE = '[data-testid="community-membership-toggle"]';

const login = (who: { email: string; password: string }) => {
	cy.clearCookies();
	cy.loginAs(who.email, who.password);
};

const status = (url: string) =>
	cy.request({ url, failOnStatusCode: false }).its("status");

/** Leaving asks first. */
function leave() {
	cy.get(TOGGLE).find("button").click();
	cy.get('[role="alertdialog"]').contains("button", "Sair do grupo").click();
}

function expectCountsOnly() {
	cy.get('[data-testid="community-member-count"]').should("have.text", "2");
	cy.get("main")
		.should("contain.text", "2 pessoas participam")
		.and("contain.text", "1 comentário");
	cy.get('[data-testid="community-tab-comentarios"]').should("be.visible");
	cy.get('[data-testid="community-tab-membros"]').should("not.exist");
	cy.get('[data-testid="community-tab-seguidores"]').should("not.exist");
	cy.get('[data-testid="open-members-modal"]').should("not.exist");
	cy.get("main")
		.should("not.contain.text", "seguidor")
		.and("not.contain.text", "Criado por")
		.and("not.contain.text", "@marta");
	cy.get('[data-testid="community-comments"]').should("contain.text", "@noemi");
	// Nor in what the server sends along with the page.
	cy.request(PAGE)
		.its("body")
		.should("not.include", "marta")
		.and("not.include", "createdBy");
}

function expectPeople() {
	cy.get("main").should("contain.text", "Criado por @marta");
	cy.get('[data-testid="open-members-modal"]').click();
	cy.get('[data-testid="community-members"]')
		.should("contain.text", "@marta")
		.and("contain.text", "@noemi")
		.and("not.contain.text", "@lia");
	cy.get('[data-testid="community-tab-seguidores"]').should("not.exist");
}

beforeEach(() => {
	cy.resetDb();
	cy.seedDb({
		users: [marta, noemi, davi, lia, rute],
		books: [bookFixture.book],
		verses: bookFixture.verses,
		communities: [
			{
				slug: GROUP,
				name: "Vigias da Manhã",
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
		communityFollows: [{ username: davi.username, communitySlug: GROUP }],
	});
	cy.task("db:seedComment", {
		username: noemi.username,
		abbrev: "gn",
		chapter: 1,
		verseNumber: 1,
		text: "Nota inventada sobre o começo de tudo.",
	});
});

describe("Who participates in a group", () => {
	it("a visitor sees how many participate, and the authors of the notes", () => {
		cy.visit(PAGE);
		expectCountsOnly();
	});

	it("a signed-in reader who follows the group sees the same", () => {
		login(davi);
		cy.visit(PAGE);
		cy.get(TOGGLE).should("have.attr", "data-status", "none");
		expectCountsOnly();
	});

	it("someone waiting for approval sees the same", () => {
		login(lia);
		cy.visit(PAGE);
		cy.get(TOGGLE).should("have.attr", "data-status", "pending");
		expectCountsOnly();
	});

	it("a participant sees the people and who created the group", () => {
		login(noemi);
		cy.visit(PAGE);
		cy.get(TOGGLE).should("have.attr", "data-status", "approved");
		expectPeople();
	});

	it("a site moderator sees them without participating", () => {
		login(rute);
		cy.visit(PAGE);
		cy.get(TOGGLE).should("have.attr", "data-status", "none");
		expectPeople();
	});

	it("leaving closes the people list and goes back to the notes", () => {
		login(noemi);
		cy.visit(PAGE);
		cy.get('[data-testid="community-tab-membros"]').click();
		cy.get('[data-testid="community-members"]').should(
			"contain.text",
			"@marta",
		);

		leave();

		cy.get('[data-testid="community-comments"]').should("be.visible");
		cy.get('[data-testid="community-tab-membros"]').should("not.exist");
		cy.get("main")
			.should("contain.text", "1 pessoa participa")
			.and("not.contain.text", "Criado por")
			.and("not.contain.text", "@marta");
	});

	it("a leader who leaves loses the tab of requests as well", () => {
		login(marta);
		cy.request(MEMBERS_API).then((res) => {
			const row = (
				res.body.members as { userId: string; username: string }[]
			).find((member) => member.username === noemi.username);
			cy.request("POST", `/api/communities/${GROUP}/moderators/${row?.userId}`);
		});
		login(noemi);
		cy.visit(PAGE);
		cy.get('[data-testid="community-tab-solicitacoes"]').click();
		cy.get('[data-testid="community-moderation"]').should(
			"contain.text",
			"@lia",
		);

		leave();

		cy.get('[data-testid="community-comments"]').should("be.visible");
		cy.get('[data-testid="community-tab-solicitacoes"]').should("not.exist");
		cy.get("main").should("not.contain.text", "@lia");
	});

	it("the API gives the list to participants and site moderators only", () => {
		status(MEMBERS_API).should("eq", 401);
		for (const outsider of [davi, lia]) {
			login(outsider);
			cy.request({ url: MEMBERS_API, failOnStatusCode: false }).then((res) => {
				expect(res.status).to.eq(403);
				expect(JSON.stringify(res.body)).not.to.include("marta");
			});
		}
		for (const insider of [noemi, rute]) {
			login(insider);
			cy.request(MEMBERS_API).then((res) => {
				expect(res.headers["cache-control"]).to.eq("private, no-store");
				expect(
					(res.body.members as { username: string }[]).map(
						(row) => row.username,
					),
				).to.deep.eq(["marta", "noemi"]);
			});
		}
		status(`/api/communities/${GROUP}/followers`).should("eq", 404);
	});

	it("public answers describe a group without the creator's account", () => {
		cy.request("/api/communities")
			.its("body.items.0")
			.should("include", { slug: GROUP })
			.and("not.have.property", "createdBy");
		cy.request(`/api/communities/${GROUP}`)
			.its("body.community")
			.should("include", { slug: GROUP })
			.and("not.have.property", "createdBy");
		cy.request("/communities").its("body").should("not.include", "createdBy");
	});
});

describe("Group addresses and join requests", () => {
	it("an address the site uses for itself counts as taken", () => {
		login(davi);
		cy.visit("/communities/new");
		cy.get('[data-testid="community-name-input"]').type("New");
		cy.get('[data-testid="community-submit"]').click();
		cy.get('[data-testid="community-create-error"]').should(
			"have.text",
			"Esse identificador já está em uso.",
		);
		cy.location("pathname").should("eq", "/communities/new");
		cy.request({
			method: "POST",
			url: "/api/communities",
			body: { slug: "mine", name: "Meu canto", description: "" },
			failOnStatusCode: false,
		})
			.its("status")
			.should("eq", 409);
	});

	it("leaders hear once about someone who asks, cancels and asks again", () => {
		login(davi);
		cy.request("POST", JOIN_API).its("body.status").should("eq", "pending");
		cy.request("DELETE", JOIN_API);
		cy.request("POST", JOIN_API).its("body.status").should("eq", "pending");

		login(marta);
		cy.request("/api/notifications").then((res) => {
			const asked = (
				res.body.items as { type: string; actor: string }[]
			).filter((row) => row.type === "community_join_requested");
			expect(asked.map((row) => row.actor)).to.deep.eq(["davi"]);
		});
		cy.visit(PAGE);
		cy.get('[data-testid="community-tab-solicitacoes"]').click();
		cy.get('[data-testid="community-moderation"]').should(
			"contain.text",
			"@davi",
		);
	});

	it("a participant who asks again is told they are already in", () => {
		login(noemi);
		cy.request("POST", JOIN_API).its("body.status").should("eq", "approved");
	});
});
