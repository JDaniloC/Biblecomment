/**
 * The list of groups and the page of one: the reader's own groups come first
 * and say how things stand, reading with a group starts from its row, and the
 * page shows its notes, its people to who may see them and, to who leads it,
 * "Gerenciar".
 *
 * All names and texts are invented.
 */
import bookFixture from "../fixtures/book-gn.json";

// Every tour done, so none opens over the screen under test.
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

/** Marta created "Vigias"; the next five participate in it. */
const marta = person("marta");
const noemi = person("noemi");
const elias = person("elias");
const sara = person("sara");
const tiago = person("tiago");
const ester = person("ester");
/** Davi reads with "Vigias" and asked to participate in "Mulheres". */
const davi = person("davi");
/** Lia asked to participate in "Vigias". */
const lia = person("lia");
/** Each leads one of the other groups. */
const bento = person("bento");
const caleb = person("caleb");
const dalia = person("dalia");
/** Site moderator, in no group. */
const rute = person("rute", true);

const LONG_NAME = "Estudo Indutivo das Cartas Paulinas da Igreja do Caminho";
/** As long as a name may be, with nowhere to break it. */
const UNBROKEN_NAME =
	"Estudoindutivodascartaspaulinasdaigrejadocaminhonoitedaterca";

const daysAgo = (days: number) =>
	new Date(Date.now() - days * 24 * 60 * 60 * 1000 - 60_000).toISOString();

const login = (who: { email: string; password: string }) =>
	cy.loginAs(who.email, who.password);

const card = (slug: string) => `[data-testid="community-card-${slug}"]`;
const MINE = '[data-testid="my-groups"]';
const OTHERS = '[data-testid="other-groups"]';
const ROW_READ = '[data-testid="row-read-with-group"]';
const ROW_OPEN = '[data-testid="row-open-group"]';
const ROW_STATE = '[data-testid="group-state"]';
const LIST = '[data-testid="communities-list"]';
const SEARCH = '[data-testid="community-search-input"]';
const CREATE = '[data-testid="community-create-link"]';
const PEOPLE = '[data-testid="community-members"]';
const MANAGE = '[data-testid="community-manage"]';
const PANEL = '[data-testid="community-manage-panel"]';
const NOTES = '[data-testid="community-comments"]';

const PAGE = "/communities/vigias";
const READING = "Lendo com este grupo";

/** The server's page looks the same before React takes it over. */
const hydrated = () =>
	cy.get("#main-content").should(($main) => {
		const taken = Object.keys($main[0]).some((key) =>
			key.startsWith("__reactFiber"),
		);
		expect(taken, "hydrated").to.eq(true);
	});

/** Opens the list as Davi, who is reading with "Vigias" on this device. */
function visitListAsDavi() {
	login(davi);
	cy.visit("/communities", {
		onBeforeLoad(win) {
			win.localStorage.setItem("bc:community-filter:davi", "vigias");
		},
	});
	hydrated();
}

const membership = (
	username: string,
	communitySlug: string,
	status: "approved" | "pending" = "approved",
	role: "member" | "moderator" = "member",
) => ({ username, communitySlug, status, role });

const note = (
	username: string,
	days: number,
	extra: Record<string, unknown> = {},
) =>
	cy.task("db:seedComment", {
		username,
		abbrev: "gn",
		chapter: 1,
		verseNumber: 1,
		bookReference: "Gn 1:1",
		text: `Nota inventada de ${username}.`,
		createdAt: daysAgo(days),
		...extra,
	});

beforeEach(() => {
	cy.resetDb();
	cy.seedDb({
		users: [
			marta,
			noemi,
			elias,
			sara,
			tiago,
			ester,
			davi,
			lia,
			bento,
			caleb,
			dalia,
			rute,
		],
		books: [bookFixture.book],
		verses: bookFixture.verses,
		communities: [
			{
				slug: "vigias",
				name: "Vigias da Manhã",
				description: "Um capítulo por semana, conversado na quarta.",
				createdBy: marta.username,
				memberCount: 6,
			},
			{
				slug: "jovens",
				name: "Jovens da Graça",
				description: "Grupo de jovens que se reúne às sextas.",
				createdBy: bento.username,
				memberCount: 1,
			},
			{
				slug: "cartas",
				name: LONG_NAME,
				description: "Uma carta de cada vez, com calma.",
				createdBy: caleb.username,
				memberCount: 1,
			},
			{
				slug: "mulheres",
				name: "Mulheres que Oram",
				createdBy: dalia.username,
				memberCount: 1,
			},
		],
		communityMemberships: [
			membership("marta", "vigias", "approved", "moderator"),
			membership("noemi", "vigias"),
			membership("elias", "vigias"),
			membership("sara", "vigias"),
			membership("tiago", "vigias"),
			membership("ester", "vigias"),
			membership("lia", "vigias", "pending"),
			membership("bento", "jovens", "approved", "moderator"),
			membership("caleb", "cartas", "approved", "moderator"),
			membership("dalia", "mulheres", "approved", "moderator"),
			membership("davi", "mulheres", "pending"),
		],
		communityFollows: [{ username: "davi", communitySlug: "vigias" }],
	});
	note("noemi", 2);
	note("elias", 12);
	note("caleb", 45);
	note("dalia", 1);
});

describe("The list of groups", () => {
	it("puts the reader's groups first and says how each stands", () => {
		visitListAsDavi();

		cy.contains("h2", "Seus grupos").should("be.visible");
		cy.contains("h2", "Outros grupos").should("be.visible");
		cy.get(`${MINE} li`).should("have.length", 2);
		cy.get(`${OTHERS} li`).should("have.length", 2);
		cy.get(`${MINE} li`)
			.first()
			.should("have.attr", "data-testid", "community-card-vigias");

		cy.get(card("vigias"))
			.should("contain.text", "6 pessoas")
			.and("contain.text", "Último comentário há 2 dias")
			.and("contain.text", "Um capítulo por semana");
		cy.get(`${card("vigias")} ${ROW_STATE}`).should("have.text", READING);
		cy.get(`${card("mulheres")} ${ROW_STATE}`).should(
			"have.text",
			"Pedido enviado",
		);
		cy.get(`${MINE} ${ROW_OPEN}`).should("have.length", 2);
		cy.get(`${card("jovens")} ${ROW_STATE}`).should("not.exist");
		cy.get(card("jovens")).should("contain.text", "Ainda sem comentários");
		cy.get(`${card("jovens")} ${ROW_READ}`).should("be.visible");
		cy.get(card("cartas"))
			.should("contain.text", LONG_NAME)
			.and("contain.text", "1 pessoa")
			.and("contain.text", "Último comentário em ");

		cy.get("main")
			.should("not.contain.text", "seguidor")
			.and("not.contain.text", "/vigias")
			.and("contain.text", "Grupos para ler a Bíblia juntos.");
	});

	it("starts reading with a group from its row, which moves up", () => {
		visitListAsDavi();

		cy.get(`${card("jovens")} ${ROW_READ}`).click();

		cy.get(`${MINE} li`).should("have.length", 3);
		cy.get(`${MINE} li`)
			.first()
			.should("have.attr", "data-testid", "community-card-jovens");
		cy.get(`${card("jovens")} ${ROW_STATE}`).should("have.text", READING);
		cy.get(`${card("jovens")} ${ROW_OPEN}`).should("be.visible");
		cy.get(`${card("vigias")} ${ROW_STATE}`).should("not.exist");
		cy.window()
			.its("localStorage")
			.invoke("getItem", "bc:community-filter:davi")
			.should("eq", "jovens");
		cy.request("/api/communities/jovens/follow/me")
			.its("body.following")
			.should("eq", true);
	});

	it("shows the groups as they stand after going back", () => {
		visitListAsDavi();
		cy.get(`${card("jovens")} ${ROW_READ}`).click();
		cy.get(`${card("jovens")} ${ROW_OPEN}`).click();
		cy.location("pathname").should("eq", "/communities/jovens");

		cy.go("back");

		cy.get(`${MINE} ${card("jovens")} ${ROW_STATE}`).should(
			"have.text",
			READING,
		);

		// The same when the choice is made on the page of a group.
		cy.get(`${card("cartas")} h3 a`).click();
		hydrated();
		cy.get('[data-testid="read-with-group"]').click();
		cy.get('[data-testid="read-with-group"]').should("contain.text", READING);

		cy.go("back");

		cy.get(`${MINE} li`).should("have.length", 4);
		cy.get(`${MINE} ${card("cartas")} ${ROW_STATE}`).should(
			"have.text",
			READING,
		);
		cy.get(`${OTHERS} ${card("cartas")}`).should("not.exist");
	});

	it("goes back without a connection to the list as it was", () => {
		visitListAsDavi();
		cy.get(`${card("jovens")} h3 a`).click();
		hydrated();
		cy.get('[data-testid="read-with-group"]').click();
		cy.get('[data-testid="read-with-group"]').should("contain.text", READING);
		cy.window().then((win) => {
			Object.defineProperty(win.navigator, "onLine", {
				configurable: true,
				get: () => false,
			});
		});

		cy.go("back");

		cy.get(`${OTHERS} ${card("jovens")}`).should("be.visible");
		// Time enough for a newer copy to have come, had one been asked for.
		cy.wait(1500);
		cy.get(`${OTHERS} ${card("jovens")}`).should("exist");
	});

	it("keeps a name with nowhere to break inside its row", () => {
		cy.seedDb({
			communities: [
				{ slug: "emenda", name: UNBROKEN_NAME, createdBy: marta.username },
			],
		});
		cy.viewport(375, 740);
		cy.visit("/communities");

		cy.get(card("emenda")).should(($row) => {
			const row = $row[0].getBoundingClientRect();
			const name = $row[0].querySelector("h3")?.getBoundingClientRect();
			expect(name?.right, "right edge of the name").to.be.at.most(row.right);
		});
	});

	it("keeps the row in place when reading cannot start", () => {
		visitListAsDavi();
		cy.intercept("POST", "/api/communities/jovens/follow", {
			statusCode: 500,
		});

		cy.get(`${card("jovens")} ${ROW_READ}`).click();

		cy.contains("Não foi possível ligar o grupo.").should("be.visible");
		cy.get(`${OTHERS} ${card("jovens")}`).should("exist");
		cy.get(`${card("vigias")} ${ROW_STATE}`).should("have.text", READING);
	});

	it("gives a visitor one list, with a way into each group", () => {
		cy.visit("/communities");

		cy.get(`${LIST} li`).should("have.length", 4);
		cy.get("main h2").should("not.contain.text", "Seus grupos");
		cy.get("main h2").should("not.contain.text", "Outros grupos");
		cy.get(ROW_OPEN).should("have.length", 4);
		cy.get(ROW_READ).should("not.exist");
		cy.get(CREATE).should("not.exist");
		cy.get(`${card("jovens")} ${ROW_OPEN}`).click();
		cy.location("pathname").should("eq", "/communities/jovens");
	});

	it("shows one list while searching, with the same states", () => {
		visitListAsDavi();

		cy.get(SEARCH).type("vig");

		cy.get(`${LIST} li`).should("have.length", 1);
		cy.get("main h2").should("not.contain.text", "Seus grupos");
		cy.get(`${card("vigias")} ${ROW_STATE}`).should("have.text", READING);
		cy.get(`${card("vigias")}`).should(
			"contain.text",
			"Último comentário há 2 dias",
		);

		cy.get(SEARCH).clear();
		cy.contains("h2", "Seus grupos").should("be.visible");
		cy.get(`${LIST} li`).should("have.length", 4);

		cy.get(SEARCH).type("nada parecido");
		cy.get('[data-testid="communities-empty"]').should(
			"have.text",
			"Nenhum grupo encontrado.",
		);
	});

	it("keeps the answer of the latest search", () => {
		visitListAsDavi();
		cy.intercept("GET", "/api/communities?page=1&q=jov", (req) => {
			req.on("response", (res) => {
				res.setDelay(1500);
			});
		}).as("olderSearch");
		cy.intercept("GET", "/api/communities?page=1&q=mul").as("newerSearch");

		cy.get(SEARCH).type("jov");
		// The request for "jov" is on its way when the words change.
		cy.wait(600);
		cy.get(SEARCH).clear().type("mul");

		cy.wait("@newerSearch");
		cy.wait("@olderSearch");
		cy.get(`${LIST} li`)
			.should("have.length", 1)
			.and("have.attr", "data-testid", "community-card-mulheres");
	});

	it("on a phone, the row opens the group and creating comes last", () => {
		cy.viewport(375, 740);
		visitListAsDavi();

		cy.get(ROW_OPEN).should("not.be.visible");
		cy.get(ROW_READ).should("not.be.visible");
		cy.get(CREATE).then(($create) => {
			cy.get(LIST).then(($list) => {
				expect($create[0].getBoundingClientRect().top).to.be.greaterThan(
					$list[0].getBoundingClientRect().bottom,
				);
			});
		});
		cy.get(card("cartas")).click();
		cy.location("pathname").should("eq", "/communities/cartas");
	});
});

describe("The page of a group", () => {
	it("shows a visitor the numbers and the notes, with no tabs", () => {
		cy.visit(PAGE);

		cy.get('[data-testid="community-name"]').should(
			"have.text",
			"Vigias da Manhã",
		);
		cy.get('[data-testid="community-member-count"]').should("have.text", "6");
		cy.get("main")
			.should("contain.text", "6 pessoas participam")
			.and("contain.text", "2 comentários")
			.and("contain.text", "Último há 2 dias")
			.and("not.contain.text", "Criado por")
			.and("not.contain.text", "/vigias");
		cy.contains("h2", "Notas do grupo").should("be.visible");
		cy.get(NOTES)
			.should("contain.text", "noemi")
			.and("contain.text", "elias")
			.and("not.contain.text", "@noemi");
		cy.get('[role="tablist"]').should("not.exist");
		cy.get(PEOPLE).should("not.exist");
		cy.get(MANAGE).should("not.exist");
	});

	it("shows a participant the people, four at first", () => {
		login(noemi);
		cy.visit(PAGE);
		hydrated();

		cy.get("main").should("contain.text", "Criado por marta");
		cy.contains(`${PEOPLE} h2`, "Pessoas").should("be.visible");
		cy.get(`${PEOPLE} li`).should("have.length", 4);
		cy.get(`${PEOPLE} li`)
			.first()
			.should("contain.text", "marta")
			.and("contain.text", "lidera");
		cy.contains("button", "Ver as 6 pessoas").click();
		cy.get(`${PEOPLE} li`).should("have.length", 6);
		cy.get(PEOPLE).should("contain.text", "tiago");
		// By address: "elias" has the same letters.
		cy.get(`${PEOPLE} a[href="/u/lia"]`).should("not.exist");
		cy.contains("button", "Ver as 6 pessoas").should("not.exist");
		cy.get(MANAGE).should("not.exist");
	});

	it("takes the reader of a phone to the people from the number", () => {
		cy.viewport(375, 740);
		login(noemi);
		cy.visit(PAGE);
		hydrated();
		cy.get(`${PEOPLE} li`).should("have.length", 4);

		cy.get('[data-testid="open-members-modal"]').click();

		cy.get(PEOPLE).should(($people) => {
			const { top } = $people[0].getBoundingClientRect();
			expect(top).to.be.within(0, 600);
		});
	});

	it("tells its creator so once", () => {
		login(marta);
		cy.visit(PAGE);

		cy.get('[data-testid="community-creator-badge"]')
			.should("have.length", 1)
			.and("have.text", "Criado por você");
		cy.get("main").should(($main) => {
			expect($main[0].textContent?.match(/Criado por/g)).to.have.length(1);
		});
		cy.get('[data-testid="community-membership-toggle"]').should("not.exist");
	});

	it("keeps the leader's tools behind Gerenciar", () => {
		login(marta);
		cy.visit(PAGE);
		hydrated();
		cy.get(MANAGE)
			.should("contain.text", "Gerenciar")
			.and("contain.text", "1 pedido esperando");
		cy.get(PANEL).should("not.exist");

		cy.get(MANAGE).click();
		cy.get(NOTES).should("not.exist");
		cy.get(PEOPLE).should("not.exist");
		cy.get('[data-testid="community-moderation"]').should(
			"contain.text",
			"lia",
		);
		cy.get('[data-testid="community-moderation"]')
			.contains("button", "Aprovar")
			.click();
		cy.get('[data-testid="community-moderation"]').should(
			"contain.text",
			"Nenhum pedido no momento.",
		);
		cy.contains(`${PANEL} li`, "noemi")
			.contains("button", "Convidar para ajudar a liderar")
			.click();
		cy.contains(`${PANEL} li`, "noemi").should(
			"contain.text",
			"ajuda a liderar",
		);
		cy.get('[data-testid="community-danger-zone"]').should("be.visible");

		cy.contains(`${PANEL} button`, "Fechar").click();

		cy.get(PANEL).should("not.exist");
		cy.get(NOTES).should("be.visible");
		cy.get('[data-testid="community-member-count"]').should("have.text", "7");
		cy.contains(`${PEOPLE} li`, "noemi").should(
			"contain.text",
			"ajuda a liderar",
		);
		cy.contains("button", "Ver as 7 pessoas").click();
		cy.get(`${PEOPLE} a[href="/u/lia"]`).should("be.visible");
	});

	it("gives who helps to lead the requests, not the group's own data", () => {
		login(marta);
		cy.request("/api/communities/vigias/members").then((res) => {
			const row = (
				res.body.members as { userId: string; username: string }[]
			).find((member) => member.username === "noemi");
			cy.request("POST", `/api/communities/vigias/moderators/${row?.userId}`);
		});
		cy.clearCookies();
		login(noemi);
		cy.visit(PAGE);
		hydrated();

		cy.get(MANAGE).click();

		cy.get('[data-testid="community-moderation"]').should(
			"contain.text",
			"lia",
		);
		cy.contains(`${PANEL} button`, "ajudar a liderar").should("not.exist");
		cy.get('[data-testid="community-danger-zone"]').should("not.exist");
	});

	it("shows a site moderator the people, and Gerenciar", () => {
		login(rute);
		cy.visit(PAGE);

		cy.get("main").should("contain.text", "Criado por marta");
		cy.get(`${PEOPLE} li`).should("have.length", 4);
		cy.get(MANAGE).should("have.text", "Gerenciar");
	});

	it("says so when the people cannot be loaded", () => {
		login(noemi);
		cy.intercept("GET", "/api/communities/vigias/members", {
			statusCode: 500,
			body: {},
		});
		cy.visit(PAGE);

		cy.get(PEOPLE).should("contain.text", "Não foi possível carregar a lista.");
	});

	it("keeps a long name inside the question before deleting", () => {
		cy.seedDb({
			communities: [
				{ slug: "emenda", name: UNBROKEN_NAME, createdBy: marta.username },
			],
			communityMemberships: [
				membership("marta", "emenda", "approved", "moderator"),
			],
		});
		cy.viewport(375, 740);
		login(marta);
		cy.visit("/communities/emenda");
		hydrated();
		cy.get(MANAGE).click();

		cy.get('[data-testid="community-delete"]').click();

		cy.contains('[role="alertdialog"] h2', UNBROKEN_NAME).should(($title) => {
			const [title] = $title;
			expect(title.scrollWidth, "width of the words").to.be.at.most(
				title.clientWidth,
			);
		});
	});

	it("says when a search finds no note, and clears it", () => {
		const field = '[data-testid="community-comments-search"]';
		const empty = '[data-testid="community-comments-empty"]';
		login(noemi);
		cy.visit(PAGE);
		hydrated();

		cy.get(field).type("zzzz");
		cy.get(empty).should(
			"contain.text",
			"Nenhuma nota encontrada para “zzzz”.",
		);
		cy.contains("button", "Limpar busca").click();

		cy.get(field).should("have.value", "").and("be.focused");
		cy.get(empty).should("not.exist");
		cy.get(NOTES).should("contain.text", "Nota inventada de noemi.");
	});
});

/** As Enter does on a button: it has the focus and no pointer pressed it. */
const pressEnterOn = <Control extends HTMLElement>(
	button: Cypress.Chainable<JQuery<Control>>,
) =>
	button.focus().then(($button) => {
		$button[0].click();
	});

describe("The groups from the keyboard", () => {
	it("goes to the people shown, and to the list asked for by number", () => {
		login(noemi);
		cy.visit(PAGE);
		hydrated();
		cy.get(`${PEOPLE} li`).should("have.length", 4);

		pressEnterOn(cy.get('[data-testid="open-members-modal"]'));
		cy.focused().should("match", PEOPLE);

		pressEnterOn(cy.contains("button", "Ver as 6 pessoas"));
		cy.get(`${PEOPLE} li`).eq(4).find("a").should("be.focused");
	});

	it("goes back to Gerenciar when the tools close", () => {
		login(marta);
		cy.visit(PAGE);
		hydrated();
		cy.get(MANAGE).click();

		pressEnterOn(cy.contains(`${PANEL} button`, "Fechar"));

		cy.get(MANAGE).should("be.focused");
	});

	it("stays with a group started from its row", () => {
		visitListAsDavi();

		pressEnterOn(cy.get(`${card("jovens")} ${ROW_READ}`));

		cy.get(`${MINE} ${card("jovens")} h3 a`).should("be.focused");
		// Searching afterwards keeps the keyboard in the field.
		cy.get(SEARCH).type("jov");
		cy.get(`${LIST} li`).should("have.length", 1);
		cy.get(SEARCH).should("be.focused");
	});
});

describe("The groups on a phone", () => {
	beforeEach(() => {
		cy.viewport(375, 740);
	});

	/** Room enough for a finger. */
	const tappable = (selector: string) =>
		cy.get(selector).should(($control) => {
			const { height } = $control[0].getBoundingClientRect();
			expect(height, `height of ${selector}`).to.be.at.least(32);
		});

	it("shows a note of a few lines whole", () => {
		const few =
			"Uma nota inventada de poucas linhas no telefone, curta o bastante para ser lida inteira sem abrir nada.";
		note("sara", 3, { text: few });
		cy.visit(PAGE);
		hydrated();

		cy.contains(`${NOTES} li`, few).within(() => {
			cy.get('[data-testid="note-text"]').should(($text) => {
				const [text] = $text;
				expect(text.scrollHeight, "all of it").to.be.at.most(
					text.clientHeight + 1,
				);
			});
			cy.get('[data-testid="note-expand"]').should("not.exist");
		});
	});

	it("gives the small controls room to be tapped", () => {
		login(noemi);
		cy.visit(PAGE);
		hydrated();

		tappable('main a[href="/communities"]');
		tappable('[data-testid="open-members-modal"]');
		tappable('[data-testid="community-membership-toggle"] button');
		tappable(`${NOTES} li:first a[href^="/verses/"]`);
		tappable('[data-testid="community-comments-search"]');
	});

	it("keeps the last button of every person at the right edge", () => {
		login(marta);
		cy.visit(PAGE);
		hydrated();
		cy.get(MANAGE).click();
		cy.contains(`${PANEL} li`, "noemi")
			.contains("button", "Convidar para ajudar a liderar")
			.click();

		cy.contains(`${PANEL} li`, "noemi")
			.contains("button", "Retirar do grupo")
			.should(($button) => {
				const row = $button[0].closest("li")?.getBoundingClientRect();
				const { right } = $button[0].getBoundingClientRect();
				expect(right, "right edge").to.be.closeTo(row?.right ?? 0, 1);
			});
		tappable(`${PANEL} li:first button`);
	});
});
