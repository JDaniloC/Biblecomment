/**
 * Reading with a group: every comment of a verse stays on screen, the notes of
 * the group come first and marked, a strip says which group is on and turns it
 * off, and the group page turns it on with one button.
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

const person = (username: string) => ({
	username,
	email: `${username}@cypress.test`,
	password: "senha-inventada-123",
	tutorialsCompleted: TOURS,
});

type Person = ReturnType<typeof person>;

/** Marta created the group and Noemi participates in it. */
const marta = person("marta");
const noemi = person("noemi");
/** Davi has the group on his list without participating. */
const davi = person("davi");
/** Caleb has nothing to do with it. */
const caleb = person("caleb");

const GROUP = "vigias";
const NAME = "Vigias da Manhã";
const PAGE = `/communities/${GROUP}`;
const CHAPTER = "/verses/gn/1";
const VERSE_API = "/api/comments/chapter/gn/1/1";
const FOLLOWING_API = `/api/communities/${GROUP}/follow/me`;

const OF_GROUP = "Nota de quem participa sobre o começo.";
const OUTSIDE = "Nota de fora sobre o começo.";
const DARKNESS = "Primeira nota de fora sobre as trevas.";
const WATERS = "Segunda nota de fora sobre as águas.";
const OVERVIEW = "Visão geral escrita por alguém de fora.";

const SILENT_VERSE = "Ninguém do grupo comentou este versículo ainda.";
const SILENT_OVERVIEW =
	"Ninguém do grupo comentou a visão geral deste capítulo ainda.";
const OTHERS = "De outras pessoas";
const NOT_LOADED = "Não foi possível carregar os comentários.";
const NOT_OFFICIAL =
	"Grupo criado por leitores. Não é um canal oficial de nenhuma igreja.";

const PANEL = '[data-testid="comments-sidebar"]';
const LIST = '[aria-label="Lista de comentários"]';
const COUNT = '[data-testid="panel-comment-count"]';
const STRIP = '[data-testid="reading-group-chip"]';
const OFF = '[data-testid="reading-group-off"]';
const MARK = '[data-testid="from-group-badge"]';
const READ = '[data-testid="read-with-group"]';
const READ_LOGIN = '[data-testid="read-with-group-login"]';
const MEMBERSHIP = '[data-testid="community-membership-toggle"]';
const REMOVE = '[data-testid="leave-my-groups"]';
const NOTICE = '[data-testid="group-not-official"]';

const READING = "Lendo com este grupo";
const START = "Ler com este grupo";

/** Written out to the length a comment must have. */
const longEnough = (start: string) =>
	`${start} ${"Palavra inventada para completar o tamanho. ".repeat(5)}`;

const storageKey = (who: Person) => `bc:community-filter:${who.username}`;

const login = (who: Person) => cy.loginAs(who.email, who.password);

/** Opens a page as `who`, with a group already chosen on this device. */
function visitAs(who: Person, path: string, chosen?: string) {
	login(who);
	cy.visit(path, {
		onBeforeLoad(win) {
			if (chosen) win.localStorage.setItem(storageKey(who), chosen);
		},
	});
}

const chosenBy = (who: Person) =>
	cy.window().its("localStorage").invoke("getItem", storageKey(who));

const openVerse = (verse: number) =>
	cy.get(`li#${verse} button`).first().click();

const openOverview = () =>
	cy.contains("button", "Visão Geral do Capítulo").click();

/** The server's page looks the same before React takes it over. */
const hydrated = () =>
	cy.get("#main-content").should(($main) => {
		const taken = Object.keys($main[0]).some((key) =>
			key.startsWith("__reactFiber"),
		);
		expect(taken, "hydrated").to.eq(true);
	});

/** The texts show in the list of the panel in this order. */
function shouldReadInOrder(...parts: string[]) {
	cy.get(LIST).should(($list) => {
		const text = $list.text();
		const places = parts.map((part) => text.indexOf(part));
		expect(places, "all on screen").not.to.include(-1);
		expect(places, "in order").to.deep.eq(
			[...places].sort((left, right) => left - right),
		);
	});
}

const note = (
	who: Person,
	verseNumber: number,
	text: string,
	extra: Record<string, unknown> = {},
) =>
	cy.task("db:seedComment", {
		username: who.username,
		abbrev: "gn",
		chapter: 1,
		verseNumber,
		text,
		...extra,
	});

beforeEach(() => {
	cy.resetDb();
	cy.seedDb({
		users: [marta, noemi, davi, caleb],
		books: [bookFixture.book],
		verses: bookFixture.verses,
		communities: [
			{
				slug: GROUP,
				name: NAME,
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
		],
		communityFollows: [
			{ username: marta.username, communitySlug: GROUP },
			{ username: noemi.username, communitySlug: GROUP },
			{ username: davi.username, communitySlug: GROUP },
		],
	});
	// Verse 1: the group wrote, and so did someone from outside, later.
	note(noemi, 1, OF_GROUP, { createdAt: "2026-03-01T12:00:00.000Z" });
	note(caleb, 1, OUTSIDE, { createdAt: "2026-03-02T12:00:00.000Z" });
	// Verse 2 and the overview: nobody of the group wrote.
	note(caleb, 2, DARKNESS, { createdAt: "2026-03-01T12:00:00.000Z" });
	note(davi, 2, WATERS, { createdAt: "2026-03-02T12:00:00.000Z" });
	note(caleb, 1, OVERVIEW, {
		onTitle: true,
		createdAt: "2026-03-02T12:00:00.000Z",
	});
});

describe("Comments while reading with a group", () => {
	it("a verse the group did not comment shows the others' comments", () => {
		visitAs(davi, CHAPTER, GROUP);
		openVerse(2);

		cy.get(PANEL).should("contain.text", DARKNESS).and("contain.text", WATERS);
		cy.get(PANEL).should("not.contain.text", "Nenhum comentário ainda.");
		cy.get(COUNT).should("have.text", "2");
		shouldReadInOrder(SILENT_VERSE, OTHERS, WATERS, DARKNESS);
		cy.get(MARK).should("not.exist");
	});

	it("the group's notes come first, marked, and the rest after them", () => {
		visitAs(davi, CHAPTER, GROUP);
		openVerse(1);

		shouldReadInOrder(OF_GROUP, OTHERS, OUTSIDE);
		cy.get(COUNT).should("have.text", "2");
		cy.get(MARK).should("have.length", 1).and("have.text", "do grupo");
		cy.get(PANEL).should("not.contain.text", SILENT_VERSE);
	});

	it("the chapter overview is marked and ordered the same way", () => {
		visitAs(davi, CHAPTER, GROUP);
		openOverview();
		shouldReadInOrder(SILENT_OVERVIEW, OTHERS, OVERVIEW);
		cy.get(STRIP).should("contain.text", `Lendo com ${NAME}`);

		note(noemi, 1, OF_GROUP, {
			onTitle: true,
			createdAt: "2026-03-01T12:00:00.000Z",
		});
		cy.reload();
		openOverview();
		shouldReadInOrder(OF_GROUP, OTHERS, OVERVIEW);
		cy.get(MARK).should("have.length", 1);
		cy.get(PANEL).should("not.contain.text", SILENT_OVERVIEW);
	});

	it("a list that did not load is not taken from the verse before", () => {
		visitAs(davi, CHAPTER, GROUP);
		hydrated();
		openVerse(2);
		shouldReadInOrder(SILENT_VERSE, OTHERS, WATERS, DARKNESS);
		cy.intercept(
			{ method: "GET", pathname: VERSE_API, times: 1 },
			{ statusCode: 500 },
		);
		openVerse(1);

		cy.get(LIST).should("contain.text", NOT_LOADED);
		cy.get(LIST)
			.should("not.contain.text", DARKNESS)
			.and("not.contain.text", SILENT_VERSE)
			.and("not.contain.text", "Nenhum comentário ainda.");
		cy.get(COUNT).should("not.exist");

		cy.contains(`${LIST} button`, "Tentar de novo").click();
		shouldReadInOrder(OF_GROUP, OTHERS, OUTSIDE);
		cy.get(COUNT).should("have.text", "2");
		cy.get(LIST).should("not.contain.text", NOT_LOADED);
	});

	it("writing after a failed load brings the whole list back", () => {
		const written = "Comentário escrito antes de a lista aparecer.";
		visitAs(davi, CHAPTER, GROUP);
		hydrated();
		openVerse(2);
		shouldReadInOrder(SILENT_VERSE, OTHERS, WATERS, DARKNESS);
		cy.intercept(
			{ method: "GET", pathname: VERSE_API, times: 1 },
			{ statusCode: 500 },
		);
		openVerse(1);
		cy.get(LIST).should("contain.text", NOT_LOADED);

		cy.contains(`${PANEL} button`, "Comentar").click();
		cy.get('[data-testid="comment-composer-textarea"]').type(
			longEnough(written),
			{ delay: 0 },
		);
		cy.contains("button", "Publicar comentário").click();

		shouldReadInOrder(OF_GROUP, OTHERS, written, OUTSIDE);
		cy.get(COUNT).should("have.text", "3");
		cy.get(PANEL).should("not.contain.text", SILENT_VERSE);
	});

	it("an overview that did not load does not say there is none", () => {
		visitAs(davi, CHAPTER, GROUP);
		hydrated();
		openVerse(2);
		cy.get(STRIP).should("be.visible");
		cy.intercept(
			{ method: "GET", pathname: "/api/comments/chapter/gn/1", times: 1 },
			{ statusCode: 500 },
		);
		openOverview();

		cy.get(LIST)
			.should("contain.text", NOT_LOADED)
			.and("not.contain.text", "Nenhum comentário ainda.")
			.and("not.contain.text", DARKNESS);
	});

	it("without a group the comments show as one list", () => {
		visitAs(davi, CHAPTER);
		openVerse(1);

		shouldReadInOrder(OUTSIDE, OF_GROUP);
		cy.get(PANEL).should("not.contain.text", OTHERS);
		cy.get(STRIP).should("not.exist");
		cy.get(MARK).should("not.exist");
	});

	it("a new comment from outside the group lands among the others", () => {
		const written = "Comentário novo de quem só lê com o grupo.";
		visitAs(davi, CHAPTER, GROUP);
		openVerse(1);
		cy.get(STRIP).should("be.visible");

		cy.contains(`${PANEL} button`, "Comentar").click();
		cy.get('[data-testid="comment-composer-textarea"]').type(
			longEnough(written),
			{ delay: 0 },
		);
		cy.contains("button", "Publicar comentário").click();

		shouldReadInOrder(OF_GROUP, OTHERS, written, OUTSIDE);
		cy.get(MARK).should("have.length", 1);
	});

	it("a participant's new comment is the group's, edited or not", () => {
		const written = "Comentário novo de quem participa do grupo.";
		const edited = "Comentário reescrito por quem participa do grupo.";
		visitAs(noemi, CHAPTER, GROUP);
		openVerse(2);
		cy.get(STRIP).should("be.visible");

		cy.contains(`${PANEL} button`, "Comentar").click();
		cy.get('[data-testid="comment-composer-textarea"]').type(
			longEnough(written),
			{ delay: 0 },
		);
		cy.contains("button", "Publicar comentário").click();

		shouldReadInOrder(written, OTHERS, WATERS);
		cy.get(MARK).should("have.length", 1);

		cy.get('[aria-label="Mais ações"]').first().click();
		cy.contains('[role="menuitem"]', "Editar").click();
		cy.get(`${LIST} textarea`).clear();
		cy.get(`${LIST} textarea`).type(longEnough(edited), { delay: 0 });
		cy.contains(`${LIST} button`, "Salvar").click();

		shouldReadInOrder(edited, OTHERS, WATERS);
		cy.get(MARK).should("have.length", 1);
	});

	it("no longer shows the old group address beside an author", () => {
		note(caleb, 3, "Comentário antigo, publicado dentro de um grupo.", {
			communitySlug: GROUP,
		});
		visitAs(davi, CHAPTER);
		openVerse(3);

		cy.get(PANEL).should("contain.text", "Comentário antigo");
		cy.get('[data-testid^="comment-community-badge"]').should("not.exist");
		cy.get(PANEL).should("not.contain.text", `/${GROUP}`);
		for (const url of [
			"/api/comments/chapter/gn/1/3",
			"/api/comments/chapter/gn/1",
			`/api/communities/${GROUP}/comments`,
		]) {
			cy.request(url)
				.its("body")
				.then((body) => {
					expect(JSON.stringify(body)).not.to.include("communitySlug");
				});
		}
	});

	it("the comment routes say which group is on and which comments are its", () => {
		const asked = `${VERSE_API}?community=${GROUP}`;
		const group = { slug: GROUP, name: NAME };

		cy.request(asked).then((res) => {
			expect(res.body.group).to.deep.eq({
				...group,
				following: null,
				viewerIsMember: false,
			});
			expect(
				(res.body.prioritized as { fromGroup?: boolean }[]).map(
					(row) => row.fromGroup,
				),
			).to.deep.eq([true]);
			expect(
				(res.body.others as { fromGroup?: boolean }[]).filter(
					(row) => row.fromGroup,
				),
			).to.have.length(0);
		});
		login(davi);
		cy.request(asked)
			.its("body.group")
			.should("deep.eq", {
				...group,
				following: true,
				viewerIsMember: false,
			});
		cy.clearCookies();
		login(noemi);
		cy.request(asked)
			.its("body.group")
			.should("deep.eq", {
				...group,
				following: true,
				viewerIsMember: true,
			});
		cy.request(`${VERSE_API}?community=fantasma`)
			.its("body.group")
			.should("eq", null);
		cy.request(VERSE_API).its("body.group").should("eq", null);
		cy.request("/api/comments/chapter/gn/1?community=fantasma")
			.its("body.group")
			.should("eq", null);
	});
});

describe("The strip that says who one is reading with", () => {
	it("turns the group off where it is, at once", () => {
		visitAs(davi, CHAPTER, GROUP);
		openVerse(1);
		cy.get(STRIP).should("contain.text", `Lendo com ${NAME}`);
		cy.window().then((win) => {
			Object.assign(win, { stillTheSamePage: true });
		});

		cy.get(OFF)
			.should("have.attr", "aria-label", `Parar de ler com ${NAME}`)
			.click();

		cy.get(STRIP).should("not.exist");
		cy.get(MARK).should("not.exist");
		cy.get(PANEL).should("not.contain.text", OTHERS);
		shouldReadInOrder(OUTSIDE, OF_GROUP);
		chosenBy(davi).should("eq", null);
		cy.window().should("have.property", "stillTheSamePage", true);
	});

	it("follows the choice made in the account menu, without a reload", () => {
		const choose = (option: string) => {
			cy.get('[aria-label="Menu da conta"]').click();
			cy.get('[data-testid="active-community-select"]').click();
			cy.get('[data-testid="active-community-search"]').should(
				"have.attr",
				"placeholder",
				"Buscar grupo…",
			);
			cy.get(`[data-testid="active-community-option-${option}"]`).click();
		};
		visitAs(davi, CHAPTER);
		openVerse(1);
		cy.get(STRIP).should("not.exist");

		cy.get('[aria-label="Menu da conta"]').click();
		cy.get('[data-testid="active-community-select"]')
			.should("contain.text", "Lendo com")
			.and("contain.text", "Nenhum grupo");
		cy.get('[aria-label="Menu da conta"]').click({ force: true });
		choose(GROUP);

		cy.get(STRIP).should("contain.text", `Lendo com ${NAME}`);
		cy.get(MARK).should("have.length", 1);
		shouldReadInOrder(OF_GROUP, OTHERS, OUTSIDE);

		choose("none");

		cy.get(STRIP).should("not.exist");
		cy.get(MARK).should("not.exist");
		shouldReadInOrder(OUTSIDE, OF_GROUP);
	});
});

describe("A group that no longer applies", () => {
	function shouldReadWithoutGroup(who: Person) {
		chosenBy(who).should("eq", null);
		openVerse(1);
		cy.get(PANEL).should("contain.text", OUTSIDE).and("contain.text", OF_GROUP);
		cy.get(STRIP).should("not.exist");
		cy.get(MARK).should("not.exist");
		cy.get('[aria-label="Menu da conta"]').click();
		cy.get('[data-testid="active-community-select"]').should(
			"contain.text",
			"Nenhum grupo",
		);
	}

	it("a group that does not exist is let go on opening a chapter", () => {
		visitAs(davi, CHAPTER, "fantasma");
		shouldReadWithoutGroup(davi);
	});

	it("so is a group that is not on the reader's list", () => {
		visitAs(caleb, CHAPTER, GROUP);
		shouldReadWithoutGroup(caleb);
	});

	it("taking it off the list on its page stops reading with it", () => {
		visitAs(davi, PAGE, GROUP);
		cy.get(READ).should("contain.text", READING);

		cy.get(REMOVE).should("have.text", "Tirar dos meus grupos").click();

		cy.get(REMOVE).should("not.exist");
		cy.get(READ).should("contain.text", START);
		chosenBy(davi).should("eq", null);
		cy.request(FOLLOWING_API).its("body.following").should("eq", false);
		cy.visit(CHAPTER);
		openVerse(1);
		cy.get(PANEL).should("contain.text", OUTSIDE);
		cy.get(STRIP).should("not.exist");
	});

	it("deleting the group stops reading with it", () => {
		visitAs(marta, PAGE, GROUP);
		// Said only once React has the page, and its buttons answer.
		cy.get(READ).should("contain.text", READING);
		cy.get('[data-testid="community-manage"]').click();
		cy.get('[data-testid="community-delete"]')
			.should("have.text", "Excluir grupo")
			.click();
		cy.get('[role="alertdialog"]')
			.should("contain.text", `Excluir o grupo "${NAME}"?`)
			.contains("button", "Excluir grupo")
			.click();

		cy.location("pathname").should("eq", "/communities");
		cy.contains("Grupo excluído.").should("be.visible");
		chosenBy(marta).should("eq", null);
	});
});

const NOTES_FIRST = "As notas do grupo aparecem primeiro em cada capítulo.";

describe("The main button of a group page", () => {
	it("one click follows and turns the group on", () => {
		visitAs(caleb, PAGE);
		cy.contains(NOTES_FIRST).should("be.visible");
		hydrated();

		cy.get(READ).should("have.text", START).click();

		cy.get(READ).should("contain.text", READING);
		// Reading, the button says it all.
		cy.contains(NOTES_FIRST).should("not.exist");
		chosenBy(caleb).should("eq", GROUP);
		cy.request(FOLLOWING_API).its("body.following").should("eq", true);

		cy.visit(CHAPTER);
		openVerse(1);
		cy.get(STRIP).should("contain.text", `Lendo com ${NAME}`);
		cy.get(MARK).should("have.length", 1);

		// The same button turns it off, and the group stays on the list.
		cy.visit(PAGE);
		hydrated();
		cy.get(READ).should("contain.text", READING).click();
		cy.get(READ).should("have.text", START);
		chosenBy(caleb).should("eq", null);
		cy.request(FOLLOWING_API).its("body.following").should("eq", true);
	});

	it("opening the page follows nothing", () => {
		visitAs(caleb, PAGE);
		hydrated();
		cy.get(READ).should("have.text", START);
		cy.get(REMOVE).should("not.exist");
		cy.wait(500);
		chosenBy(caleb).should("eq", null);
		cy.request(FOLLOWING_API).its("body.following").should("eq", false);
	});

	it("says so when the group cannot be turned on", () => {
		cy.intercept("POST", `/api/communities/${GROUP}/follow`, {
			statusCode: 500,
			body: { error: "Internal server error" },
		});
		visitAs(caleb, PAGE);
		hydrated();

		cy.get(READ).click();

		cy.contains("Não foi possível ligar o grupo.").should("be.visible");
		cy.get(READ).should("have.text", START);
		chosenBy(caleb).should("eq", null);
	});

	it("a visitor signs in and lands on the group, already reading", () => {
		cy.visit(PAGE);
		cy.contains(NOTES_FIRST).should("be.visible");
		hydrated();
		cy.get(READ_LOGIN)
			.should("have.text", "Entrar para ler com este grupo")
			.and("have.attr", "href", "/login")
			.and("have.attr", "rel", "nofollow")
			.click();

		cy.location("pathname", { timeout: 10000 }).should("eq", "/login");
		cy.location("search").should(
			"eq",
			`?callbackUrl=${encodeURIComponent(PAGE)}`,
		);
		cy.get("input#login-email").type(caleb.email);
		cy.get("input#login-password").type(caleb.password);
		cy.get('button[type="submit"]').click();

		cy.location("pathname", { timeout: 10000 }).should("eq", PAGE);
		cy.get(READ).should("contain.text", READING);
		cy.location("search").should("eq", "");
		chosenBy(caleb).should("eq", GROUP);
		cy.request(FOLLOWING_API).its("body.following").should("eq", true);
	});

	it("asking to participate says what it means and stays pending", () => {
		visitAs(caleb, PAGE);
		hydrated();
		cy.contains(
			"Para os seus comentários contarem para o grupo, inclusive os que você já escreveu.",
		).should("be.visible");
		cy.get(MEMBERSHIP)
			.should("have.attr", "data-status", "none")
			.find("button")
			.should("have.length", 1)
			.and("have.text", "Pedir para participar")
			.click();

		const pending = () => {
			cy.get(MEMBERSHIP)
				.should("have.attr", "data-status", "pending")
				.and("contain.text", "Pedido enviado")
				.find("button")
				.should("have.length", 1)
				.and("have.text", "Cancelar pedido");
		};
		pending();
		cy.reload();
		pending();
		chosenBy(caleb).should("eq", null);
	});

	it("leaving asks first, and the reader goes on reading with the group", () => {
		const leave = () =>
			cy
				.get(MEMBERSHIP)
				.should("have.attr", "data-status", "approved")
				.contains("button", "Sair do grupo")
				.click();
		visitAs(noemi, PAGE, GROUP);
		hydrated();
		cy.get(READ).should("contain.text", READING);

		leave();
		cy.get('[role="alertdialog"]')
			.should("contain.text", "Sair do grupo?")
			.and(
				"contain.text",
				"Seus comentários deixam de aparecer nas notas do grupo. Você pode continuar lendo com ele.",
			)
			.contains("button", "Cancelar")
			.click();
		cy.get(MEMBERSHIP).should("have.attr", "data-status", "approved");

		leave();
		cy.get('[role="alertdialog"]').contains("button", "Sair do grupo").click();

		cy.get(MEMBERSHIP).should("have.attr", "data-status", "none");
		cy.get(READ).should("contain.text", READING);
		chosenBy(noemi).should("eq", GROUP);
		cy.request(FOLLOWING_API).its("body.following").should("eq", true);
	});

	it("whoever created the group has no membership line", () => {
		visitAs(marta, PAGE);
		cy.get('[data-testid="community-creator-badge"]').should(
			"have.text",
			"Criado por você",
		);
		cy.get(READ).should("have.text", START);
		cy.get(MEMBERSHIP).should("not.exist");
		cy.get(REMOVE).should("not.exist");
	});

	it("on a phone the actions are one column across the page", () => {
		cy.viewport(375, 740);
		visitAs(davi, PAGE);
		cy.get('[data-testid="community-actions"]').then(($actions) => {
			const width = $actions.width() ?? 0;
			expect(width, "the column is wide").to.be.greaterThan(250);
			cy.get(READ).invoke("outerWidth").should("be.closeTo", width, 1);
		});
		cy.get(READ).then(($button) => {
			const bottom = $button[0].getBoundingClientRect().bottom;
			cy.get(MEMBERSHIP).should(($line) => {
				expect($line[0].getBoundingClientRect().top).to.be.at.least(bottom);
			});
		});
		cy.document().should((doc) => {
			const page = doc.documentElement;
			expect(page.scrollWidth, "no sideways scroll").to.be.at.most(
				page.clientWidth,
			);
		});
	});

	it("on a phone a long name shows whole, on the page and in the list", () => {
		const name = "Jovens da Zona Norte: estudo bíblico de quarta à noite";
		cy.seedDb({
			communities: [{ slug: "zona-norte", name, createdBy: marta.username }],
		});
		cy.viewport(375, 740);

		cy.visit("/communities/zona-norte");
		shouldShowWhole('[data-testid="community-name"]', name);

		cy.visit("/communities");
		shouldShowWhole('[data-testid="community-card-zona-norte"] h3', name);
	});
});

/** The text is on screen to its last letter, not cut with an ellipsis. */
function shouldShowWhole(selector: string, text: string) {
	cy.get(selector).should(($title) => {
		expect($title[0].textContent).to.eq(text);
		expect($title[0].scrollWidth, "nothing cut off").to.be.at.most(
			$title[0].clientWidth,
		);
	});
}

/** In what is on screen; scripts and hidden text do not count. */
function shouldNotSayCommunity() {
	cy.get("body").should(($body) => {
		expect($body[0].innerText).not.to.match(/comunidade/i);
	});
}

describe("What a group is called and what it is not", () => {
	it("is a group on screen, at the same address", () => {
		cy.visit("/communities");
		cy.title().should("eq", "Grupos | Bible Comment");
		cy.contains("h1", "Grupos").should("be.visible");
		cy.get('[data-testid="header-communities-link"]').should(
			"have.attr",
			"title",
			"Grupos",
		);
		shouldNotSayCommunity();

		cy.visit(PAGE);
		cy.title().should("contain", "Grupo");
		cy.contains("a", "← Grupos").should("be.visible");
		shouldNotSayCommunity();
	});

	it("says it is made by readers, on its page and before it is created", () => {
		login(marta);
		cy.visit(PAGE);
		cy.get(NOTICE).should("have.text", NOT_OFFICIAL);

		cy.visit("/communities/new");
		cy.title().should("eq", "Criar um grupo | Bible Comment");
		cy.get(NOTICE).should("have.text", NOT_OFFICIAL);
	});
});
