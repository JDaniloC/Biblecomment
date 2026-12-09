/**
 * "Gerenciar" on the page of a group: its requests, its people and its data,
 * each for who may have it, reachable by `?gerenciar=` and by a join notice.
 * Also searching its notes, and the address of a group that is not there.
 *
 * All names and texts are invented.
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

/** Marta created the group; Elias and Tiago help her to lead it. */
const marta = person("marta");
const elias = person("elias");
const tiago = person("tiago");
/** Participants. */
const noemi = person("noemi");
const sara = person("sara");
/** Lia asked to participate; Davi has not yet. */
const lia = person("lia");
const davi = person("davi");
/** Site moderator, not a participant. */
const rute = person("rute", true);

const PAGE = "/communities/vigias";
const API = "/api/communities/vigias";

const MANAGE = '[data-testid="community-manage"]';
const PANEL = '[data-testid="community-manage-panel"]';
const REQUESTS = '[data-testid="community-moderation"]';
const PEOPLE_TOOLS = '[data-testid="community-manage-people"]';
const DATA = '[data-testid="community-manage-data"]';
const DANGER = '[data-testid="community-danger-zone"]';
const NAME_FIELD = '[data-testid="community-edit-name"]';
const ABOUT_FIELD = '[data-testid="community-edit-description"]';
const NAME = '[data-testid="community-name"]';
const COUNT = '[data-testid="community-member-count"]';
const PEOPLE = '[data-testid="community-members"]';
const NOTES = '[data-testid="community-comments"]';
const CARDS = `${NOTES} > ul > li`;
const SEARCH = '[data-testid="community-comments-search"]';
const SEARCH_FAILED = '[data-testid="community-comments-search-failed"]';
const LOAD_MORE = '[data-testid="community-comments-load-more"]';
const BELL = 'header button[aria-label*="otificaç"]';

const HELP = "Convidar para ajudar a liderar";
const NO_HELP = "Tirar da liderança";
const REMOVE = "Retirar do grupo";
const SAVE = "Salvar";

const login = (who: { email: string; password: string }) =>
	cy.loginAs(who.email, who.password);

/** The server's page looks the same before React takes it over. */
const hydrated = () =>
	cy.get("#main-content").should(($main) => {
		const taken = Object.keys($main[0]).some((key) =>
			key.startsWith("__reactFiber"),
		);
		expect(taken, "hydrated").to.eq(true);
	});

function openPage(who: { email: string; password: string }, address = PAGE) {
	login(who);
	cy.visit(address);
	hydrated();
}

function openManage(who: { email: string; password: string }) {
	openPage(who);
	cy.get(MANAGE).click();
	cy.get(PANEL).should("be.visible");
}

/** The row of a person among the tools. */
const row = (username: string) => cy.contains(`${PEOPLE_TOOLS} li`, username);

const answer = (label: string) =>
	cy.get('[role="alertdialog"]').contains("button", label).click();

const daysAgo = (days: number) =>
	new Date(Date.now() - days * 24 * 60 * 60 * 1000 - 60_000).toISOString();

const note = (username: string, days: number, text: string) =>
	cy.task("db:seedComment", {
		username,
		abbrev: "gn",
		chapter: 1,
		verseNumber: 1,
		bookReference: "Gn 1:1",
		text,
		createdAt: daysAgo(days),
	});

const membership = (
	username: string,
	status: "approved" | "pending" = "approved",
	role: "member" | "moderator" = "member",
) => ({ username, communitySlug: "vigias", status, role });

beforeEach(() => {
	cy.resetDb();
	cy.seedDb({
		users: [marta, elias, tiago, noemi, sara, lia, davi, rute],
		books: [bookFixture.book],
		verses: bookFixture.verses,
		communities: [
			{
				slug: "vigias",
				name: "Vigias da Manhã",
				description: "Um capítulo por semana, conversado na quarta.",
				createdBy: marta.username,
				memberCount: 5,
			},
		],
		communityMemberships: [
			membership("marta", "approved", "moderator"),
			membership("elias", "approved", "moderator"),
			membership("tiago", "approved", "moderator"),
			membership("noemi"),
			membership("sara"),
			membership("lia", "pending"),
		],
		communityFollows: [{ username: "noemi", communitySlug: "vigias" }],
	});
	note("noemi", 2, "Nota inventada de noemi.");
	note("sara", 12, "Nota inventada de sara.");
});

describe("The data of a group", () => {
	it("is renamed by its creator, and the page says so at once", () => {
		openManage(marta);
		cy.get(NAME_FIELD).should("have.value", "Vigias da Manhã");
		cy.get(DATA).should("contain.text", "O endereço do grupo não muda.");

		cy.get(NAME_FIELD).clear().type("Sentinelas");
		cy.get(ABOUT_FIELD).clear().type("Leitura ao amanhecer.");
		cy.get(DATA).contains("button", SAVE).click();

		cy.contains("Grupo atualizado.").should("be.visible");
		cy.get(NAME).should("have.text", "Sentinelas");
		cy.get("main header").should("contain.text", "Leitura ao amanhecer.");
		cy.location("pathname").should("eq", PAGE);
		cy.get('[data-testid="community-delete"]').click();
		cy.contains('[role="alertdialog"] h2', "Sentinelas").should("be.visible");
		answer("Cancelar");

		// Leaving and coming back shows what was saved.
		cy.get('main a[href="/communities"]').click();
		cy.location("pathname").should("eq", "/communities");
		cy.go("back");
		cy.get(NAME).should("have.text", "Sentinelas");
	});

	it("asks for a name of two letters before saving", () => {
		cy.intercept("PATCH", API).as("save");
		openManage(marta);

		cy.get(NAME_FIELD).clear().type(" a ");
		cy.get(DATA).contains("button", SAVE).click();

		cy.get(DATA).should(
			"contain.text",
			"O nome precisa ter pelo menos 2 letras.",
		);
		cy.get(NAME).should("have.text", "Vigias da Manhã");
		cy.get("@save.all").should("have.length", 0);
	});

	it("keeps what was typed when it cannot be saved", () => {
		cy.intercept("PATCH", API, { statusCode: 500, body: {} });
		openManage(marta);

		cy.get(NAME_FIELD).clear().type("Sentinelas");
		cy.get(DATA).contains("button", SAVE).click();

		cy.get(DATA).should("contain.text", "Não foi possível salvar.");
		cy.get(NAME_FIELD).should("have.value", "Sentinelas");
		cy.get(NAME).should("have.text", "Vigias da Manhã");
	});
});

describe("The people of a group in Gerenciar", () => {
	it("takes a person out after asking, and the page catches up", () => {
		openManage(marta);
		row("noemi").contains("button", REMOVE).click();
		cy.get('[role="alertdialog"]')
			.should("contain.text", "Retirar noemi do grupo?")
			.and(
				"contain.text",
				"Os comentários dessa pessoa deixam de aparecer nas notas do grupo, e o grupo sai da lista dela. Ela pode pedir para participar de novo.",
			);

		answer(REMOVE);

		cy.contains("noemi não participa mais do grupo.").should("be.visible");
		cy.contains(`${PEOPLE_TOOLS} li`, "noemi").should("not.exist");
		cy.get(COUNT).should("have.text", "4");
		cy.get("main header").should("contain.text", "1 comentário");
		cy.contains(`${PANEL} button`, "Fechar").click();
		cy.get(NOTES)
			.should("contain.text", "Nota inventada de sara.")
			.and("not.contain.text", "Nota inventada de noemi.");
		cy.get(PEOPLE).should("not.contain.text", "noemi");
		cy.requestAs(noemi, "GET", `${API}/membership/me`)
			.its("body")
			.should("include", { status: "none" });
		cy.requestAs(noemi, "GET", `${API}/follow/me`)
			.its("body")
			.should("include", { following: false });
	});

	it("keeps the person when the question is dismissed", () => {
		openManage(marta);
		row("noemi").contains("button", REMOVE).click();

		answer("Cancelar");

		row("noemi").should("be.visible");
		cy.get(COUNT).should("have.text", "5");
	});

	it("takes off the list someone who is already gone", () => {
		openManage(marta);
		row("noemi").should("be.visible");
		cy.requestAs(marta, "GET", `${API}/members`).then((res) => {
			const { members } = res.body as {
				members: { userId: string; username: string }[];
			};
			const gone = members.find((member) => member.username === "noemi");
			cy.requestAs(rute, "DELETE", `${API}/members/${gone?.userId}`);
		});

		row("noemi").contains("button", REMOVE).click();
		answer(REMOVE);

		cy.contains("Essa pessoa já não participa do grupo.").should("be.visible");
		cy.contains(`${PEOPLE_TOOLS} li`, "noemi").should("not.exist");
		cy.get(COUNT).should("have.text", "4");
	});

	it("lets the creator ask for help with leading, and take it back", () => {
		openManage(marta);

		row("noemi").contains("button", HELP).click();
		row("noemi").should("contain.text", "ajuda a liderar");
		row("noemi").contains("button", NO_HELP).click();

		row("noemi").should("not.contain.text", "ajuda a liderar");
		row("noemi").contains("button", HELP).should("be.visible");
		row("marta").find("button").should("not.exist");
		cy.get(PANEL).should("not.contain.text", "moderador");
	});

	it("gives who helps to lead the removal of plain participants only", () => {
		openManage(elias);

		cy.get(REQUESTS).should("contain.text", "lia");
		row("noemi").contains("button", REMOVE).should("be.visible");
		row("marta").find("button").should("not.exist");
		row("tiago").find("button").should("not.exist");
		row("elias").find("button").should("not.exist");
		cy.get(PANEL).should("not.contain.text", HELP);
		cy.get(DATA).should("not.exist");
		cy.get(DANGER).should("not.exist");
	});

	it("gives a site moderator the people and the data, without requests", () => {
		cy.intercept("GET", `${API}/requests`).as("requests");
		openManage(rute);

		row("noemi").contains("button", REMOVE).should("be.visible");
		row("tiago").contains("button", REMOVE).should("be.visible");
		row("marta").find("button").should("not.exist");
		cy.get(PANEL).should("not.contain.text", HELP);
		cy.get(REQUESTS).should("not.exist");
		cy.get(NAME_FIELD).should("have.value", "Vigias da Manhã");
		cy.get(DANGER).should("not.exist");
		cy.get("@requests.all").should("have.length", 0);
	});

	it("gives a participant nothing, even from the address", () => {
		openPage(noemi, `${PAGE}?gerenciar=dados`);

		cy.get(PEOPLE).should("contain.text", "marta");
		cy.get(NOTES).should("be.visible");
		cy.get(MANAGE).should("not.exist");
		cy.get(PANEL).should("not.exist");
	});

	it("keeps the buttons of a person within reach on a phone", () => {
		cy.viewport(375, 740);
		openManage(marta);

		row("noemi")
			.find("button")
			.should("have.length", 2)
			.each(($button) => {
				const edge = $button[0].closest("li")?.getBoundingClientRect().right;
				const box = $button[0].getBoundingClientRect();
				expect(box.right, "right edge").to.be.at.most((edge ?? 0) + 1);
				expect(box.height, "height").to.be.at.least(32);
			});
		cy.document().should((doc) => {
			expect(doc.documentElement.scrollWidth, "page width").to.be.at.most(375);
		});
	});
});

describe("The address of Gerenciar", () => {
	it("opens on the section asked for", () => {
		cy.viewport(375, 740);
		openPage(marta, `${PAGE}?gerenciar=dados`);

		cy.get(DATA).should(($section) => {
			const { top } = $section[0].getBoundingClientRect();
			expect(top, "top of the section").to.be.within(0, 300);
		});
		cy.focused().should("match", DATA);
	});

	it("follows the panel as it is opened and closed", () => {
		openPage(marta);
		cy.get(MANAGE).click();
		cy.location("search").should("eq", "?gerenciar=pedidos");

		cy.reload();
		hydrated();
		cy.get(PANEL).should("be.visible");
		cy.contains(`${PANEL} button`, "Fechar").click();

		cy.location("search").should("eq", "");
		cy.get(PANEL).should("not.exist");
		cy.get(NOTES).should("be.visible");
	});

	/** Davi asks to participate, and Marta presses the notice about it. */
	function pressNoticeOfDavi() {
		cy.requestAs(davi, "POST", `${API}/join`).its("status").should("eq", 200);
		cy.get(BELL).click();
		cy.contains("a", "@davi solicitou entrar em Vigias da Manhã.").click();
		cy.location("search").should("eq", "?gerenciar=pedidos");
		cy.get(REQUESTS).should("contain.text", "davi");
	}

	it("takes a join notice to the requests, from the page of the group", () => {
		openPage(marta);
		cy.get(MANAGE).should("contain.text", "1 pedido esperando");

		pressNoticeOfDavi();

		cy.get(MANAGE).should("contain.text", "2 pedidos esperando");
	});

	it("brings in the request of a notice pressed with the requests open", () => {
		openPage(marta, `${PAGE}?gerenciar=pedidos`);
		cy.get(REQUESTS).should("contain.text", "lia");

		pressNoticeOfDavi();
	});

	it("takes a join notice to the requests, from elsewhere", () => {
		login(marta);
		cy.visit("/communities");
		hydrated();

		pressNoticeOfDavi();

		cy.location("pathname").should("eq", PAGE);
	});

	it("keeps the badge and the count up to date as requests are answered", () => {
		note("lia", 1, "Nota inventada de lia.");
		openManage(marta);

		cy.get(REQUESTS).contains("button", "Aprovar").click();

		cy.get(REQUESTS).should("contain.text", "Nenhum pedido no momento.");
		cy.get(MANAGE).should("not.contain.text", "pedido");
		cy.get(COUNT).should("have.text", "6");
		cy.get("main header").should("contain.text", "3 comentários");
		row("lia").should("be.visible");
		cy.contains(`${PANEL} button`, "Fechar").click();
		cy.get(NOTES).should("contain.text", "Nota inventada de lia.");
	});
});

describe("Searching the notes of a group", () => {
	const comments = (query: Record<string, string>) => ({
		method: "GET",
		pathname: `${API}/comments`,
		query,
	});

	it("says when it cannot be done, keeps the notes and tries again", () => {
		// A flag, not `times: 1`: the browser asks again by itself after a reset.
		const connection = { down: true };
		cy.intercept(comments({ q: "sara" }), (req) => {
			if (connection.down) req.destroy();
			else req.continue();
		});
		openPage(noemi);

		cy.get(SEARCH).type("sara");

		cy.get(SEARCH_FAILED).should(
			"contain.text",
			"Não foi possível buscar por “sara”. As notas abaixo são as de antes.",
		);
		cy.get(CARDS).should("have.length", 2);
		cy.then(() => {
			connection.down = false;
		});
		cy.contains("button", "Tentar de novo").click();

		cy.get(CARDS).should("have.length", 1);
		cy.get(NOTES).should("contain.text", "Nota inventada de sara.");
		cy.get(SEARCH_FAILED).should("not.exist");
	});

	it("goes back to the notes without a connection", () => {
		openPage(noemi);
		cy.get(SEARCH).type("sara");
		cy.get(CARDS).should("have.length", 1);
		cy.intercept(comments({ page: "1" }), { forceNetworkError: true });
		cy.get(SEARCH).clear().type("noemi");
		cy.get(SEARCH_FAILED).should("contain.text", "“noemi”");
		cy.get(CARDS).should("have.length", 1);

		cy.get(SEARCH).clear();

		cy.get(SEARCH_FAILED).should("not.exist");
		cy.get(CARDS).should("have.length", 2);
	});

	/** More notes than one page holds, and an old one with a word of its own. */
	function manyNotes() {
		Cypress._.times(23, (index) => {
			note("noemi", 13 + index, `Anotação inventada ${index + 1}.`);
		});
		note("sara", 60, "Nota inventada com a palavra girassol.");
	}

	it("keeps a late page out of a newer search", () => {
		manyNotes();
		cy.intercept(comments({ page: "2" }), (req) => {
			req.on("response", (res) => {
				res.setDelay(2000);
			});
		}).as("latePage");
		openPage(noemi);
		cy.get(CARDS).should("have.length", 20);

		cy.get(LOAD_MORE).click();
		cy.get(SEARCH).type("girassol");
		cy.get(CARDS).should("have.length", 1);
		cy.wait("@latePage");
		// Time enough for the page to have been added, were it going to be.
		cy.wait(500);

		cy.get(CARDS).should("have.length", 1);
		cy.get(LOAD_MORE).should("not.exist");
	});

	it("asks for more of the list on screen while a search is on its way", () => {
		manyNotes();
		cy.intercept(comments({ q: "girassol" }), (req) => {
			req.on("response", (res) => {
				res.setDelay(2500);
			});
		});
		cy.intercept(comments({ page: "2" })).as("nextPage");
		openPage(noemi);
		cy.get(CARDS).should("have.length", 20);

		cy.get(SEARCH).type("girassol");
		cy.wait(600);
		cy.get(LOAD_MORE).click();

		cy.wait("@nextPage").its("request.url").should("not.include", "q=");
		cy.get(CARDS).should("have.length", 26);
		cy.get(CARDS).should("have.length", 1);
	});
});

/** What the browser sends for the second press of a double press or tap. */
const AGAIN = { eventConstructor: "MouseEvent", detail: 2 };

describe("A double press in Gerenciar", () => {
	it("answers a single request", () => {
		cy.requestAs(davi, "POST", `${API}/join`).its("status").should("eq", 200);
		openManage(marta);
		cy.get(`${REQUESTS} li`).should("have.length", 2);
		cy.get(`${REQUESTS} li`).first().contains("button", "Recusar").click();
		cy.get(`${REQUESTS} li`).should("have.length", 1);

		// The second press lands on the row that moved up.
		cy.get(REQUESTS)
			.contains("button", "Recusar")
			.should("be.enabled")
			.trigger("click", AGAIN);
		cy.wait(500);

		cy.get(`${REQUESTS} li`).should("have.length", 1);
		cy.requestAs(marta, "GET", `${API}/requests`)
			.its("body.requests")
			.should("have.length", 1);
	});

	it("keeps the role just chosen", () => {
		openManage(marta);
		row("noemi").contains("button", HELP).click();

		row("noemi")
			.contains("button", NO_HELP)
			.should("be.enabled")
			.trigger("click", AGAIN);
		cy.wait(500);

		row("noemi").should("contain.text", "ajuda a liderar");
	});

	it("leaves the question about a removal open", () => {
		openManage(marta);
		row("noemi").contains("button", REMOVE).click();

		cy.get('[role="alertdialog"]')
			.contains("button", REMOVE)
			.trigger("click", AGAIN);
		cy.wait(500);

		cy.get('[role="alertdialog"]').should("be.visible");
		cy.get(COUNT).should("have.text", "5");
		answer(REMOVE);
		cy.contains("noemi não participa mais do grupo.").should("be.visible");
	});
});

/** The id of a person, as the lists of the group give it to its creator. */
const idOf = (username: string, list: "members" | "requests") =>
	cy.requestAs(marta, "GET", `${API}/${list}`).then((res) => {
		const lists = res.body as Record<
			string,
			{ userId: string; username: string }[]
		>;
		return lists[list].find((one) => one.username === username)?.userId ?? "";
	});

describe("What happened elsewhere while the page was open", () => {
	const NOT_PENDING = "Esse pedido não está mais pendente.";

	it("is said when a request was taken back before the approval", () => {
		openManage(marta);
		cy.get(REQUESTS).should("contain.text", "lia");
		cy.requestAs(lia, "DELETE", `${API}/join`).its("status").should("eq", 200);

		cy.get(REQUESTS).contains("button", "Aprovar").click();

		cy.contains(NOT_PENDING).should("be.visible");
		cy.get(REQUESTS).should("contain.text", "Nenhum pedido no momento.");
		cy.get(COUNT).should("have.text", "5");
	});

	it("brings in who another leader approved", () => {
		openManage(marta);
		cy.get(REQUESTS).should("contain.text", "lia");
		idOf("lia", "requests").then((id) => {
			cy.requestAs(elias, "POST", `${API}/requests/${id}`);
		});

		cy.get(REQUESTS).contains("button", "Recusar").click();

		cy.contains(NOT_PENDING).should("be.visible");
		cy.get(COUNT).should("have.text", "6");
		row("lia").should("be.visible");
	});

	it("takes the tools from who no longer helps to lead", () => {
		openPage(elias, `${PAGE}?gerenciar=pedidos`);
		cy.get(REQUESTS).should("contain.text", "lia");
		idOf("elias", "members").then((id) => {
			cy.requestAs(marta, "DELETE", `${API}/moderators/${id}`);
		});

		cy.get(REQUESTS).contains("button", "Aprovar").click();

		cy.contains("Erro ao aprovar.").should("be.visible");
		cy.get(PANEL).should("not.exist");
		cy.get(MANAGE).should("not.exist");
	});

	it("takes off the list who left before being asked to help", () => {
		openManage(marta);
		row("noemi").should("be.visible");
		cy.requestAs(noemi, "DELETE", `${API}/join`)
			.its("status")
			.should("eq", 200);

		row("noemi").contains("button", HELP).click();

		cy.contains("Essa pessoa já não participa do grupo.").should("be.visible");
		cy.contains(`${PEOPLE_TOOLS} li`, "noemi").should("not.exist");
		cy.get(COUNT).should("have.text", "4");
	});
});

describe("Leaving a group", () => {
	it("brings its notes and counts up to date", () => {
		openPage(noemi);
		cy.get(CARDS).should("have.length", 2);

		cy.contains("button", "Sair do grupo").click();
		answer("Sair do grupo");

		cy.get(COUNT).should("have.text", "4");
		cy.get("main header").should("contain.text", "1 comentário");
		cy.get(CARDS).should("have.length", 1);
		cy.get(NOTES).should("not.contain.text", "Nota inventada de noemi.");
	});
});

describe("What was typed in Gerenciar", () => {
	it("is still there after the panel is closed and opened again", () => {
		openManage(marta);
		cy.get(ABOUT_FIELD).clear().type("Texto ainda por salvar.");

		cy.get(MANAGE).click();
		cy.get(PANEL).should("not.exist");
		cy.get(MANAGE).click();
		cy.get(ABOUT_FIELD).should("have.value", "Texto ainda por salvar.");

		cy.get('[data-testid="open-members-modal"]').click();
		cy.get(PANEL).should("not.exist");
		cy.get(MANAGE).click();
		cy.get(ABOUT_FIELD).should("have.value", "Texto ainda por salvar.");
		cy.get(NAME_FIELD).should("have.value", "Vigias da Manhã");
		cy.get("main header").should("contain.text", "Um capítulo por semana");
	});

	it("keeps the keyboard when the lists arrive late", () => {
		// The people are held back until the name has been typed.
		let release = Cypress._.noop;
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		cy.intercept("GET", `${API}/members`, (req) =>
			held.then(() => {
				req.continue();
			}),
		);
		openPage(marta, `${PAGE}?gerenciar=pedidos`);

		cy.get(NAME_FIELD).clear().type("Sentinelas");
		cy.then(() => release());
		row("noemi").should("exist");
		// The screen would move in the frame after the lists are in.
		cy.window().then(
			(win) =>
				new Cypress.Promise((resolve) => {
					win.requestAnimationFrame(() => {
						win.requestAnimationFrame(resolve);
					});
				}),
		);

		cy.get(NAME_FIELD).should("be.focused").and("have.value", "Sentinelas");
	});
});

/** As Enter does on a button: it has the focus and no pointer pressed it. */
const pressEnterOn = <Control extends HTMLElement>(
	button: Cypress.Chainable<JQuery<Control>>,
) =>
	button.focus().then(($button) => {
		$button[0].click();
	});

describe("Gerenciar from the keyboard", () => {
	it("stays in the requests after one is answered", () => {
		openManage(marta);

		pressEnterOn(cy.get(REQUESTS).contains("button", "Aprovar"));

		cy.get(REQUESTS).should("contain.text", "Nenhum pedido no momento.");
		cy.focused().should("match", REQUESTS);
	});

	it("stays on the button that chose a role", () => {
		openManage(marta);

		pressEnterOn(row("noemi").contains("button", HELP));

		row("noemi").contains("button", NO_HELP).should("be.focused");
	});

	it("stays on Salvar", () => {
		openManage(marta);

		pressEnterOn(cy.get(DATA).contains("button", SAVE));

		cy.contains("Grupo atualizado.").should("be.visible");
		cy.get(DATA).contains("button", SAVE).should("be.focused");
	});

	it("does not return to a button left behind", () => {
		openManage(marta);
		pressEnterOn(row("noemi").contains("button", REMOVE));
		answer("Cancelar");

		pressEnterOn(cy.get(DATA).contains("button", SAVE));

		cy.contains("Grupo atualizado.").should("be.visible");
		cy.get(DATA).contains("button", SAVE).should("be.focused");
	});
});

describe("A deleted group", () => {
	it("is not what Back leads to", () => {
		login(marta);
		cy.visit("/communities");
		hydrated();
		cy.get(`main a[href="${PAGE}"]`).first().click();
		cy.location("pathname").should("eq", PAGE);
		cy.get(MANAGE).click();
		cy.get('[data-testid="community-delete"]').click();
		answer("Excluir grupo");
		cy.location("pathname").should("eq", "/communities");

		cy.go("back");
		cy.wait(1000);

		cy.location("pathname").should("eq", "/communities");
		cy.get("main").should("not.contain.text", "Vigias da Manhã");
	});
});

describe("Finding the way", () => {
	it("says there is no group at an unknown address", () => {
		cy.request({ url: "/communities/nao-existe", failOnStatusCode: false })
			.its("status")
			.should("eq", 404);
		cy.visit("/communities/nao-existe", { failOnStatusCode: false });

		cy.contains("h1", "Grupo não encontrado").should("be.visible");
		cy.contains("Este grupo não existe mais ou o endereço está errado.").should(
			"be.visible",
		);
		cy.contains("a", "Ver os grupos").click();

		cy.location("pathname").should("eq", "/communities");
	});

	it("points the tour at the notes", () => {
		login(noemi);
		cy.visit(`${PAGE}?tour=1`);
		cy.get(".driver-popover.bc-tutorial", { timeout: 10000 }).should(
			"be.visible",
		);

		cy.get(".driver-popover-next-btn").click();
		cy.get(".driver-popover-next-btn").click();

		cy.contains(".driver-popover-title", "Notas do grupo").should("be.visible");
		cy.get('[data-tour="community-notes"]').should(
			"have.class",
			"driver-active-element",
		);
	});
});
