/**
 * The notes of a group are cards that say where each was written, and tapping
 * that opens the chapter with the comments open and this one in view.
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

const person = (username: string, tours = TOURS) => ({
	username,
	email: `${username}@cypress.test`,
	password: "senha-inventada-123",
	tutorialsCompleted: tours,
});

const marta = person("marta");
const noemi = person("noemi");
/** Nova has not seen the tour of the chapter. */
const nova = person(
	"nova",
	TOURS.filter((tour) => tour !== "chapter-v1"),
);

const PAGE = "/communities/vigias";
const SHORT = "Antes de qualquer coisa existir, Deus já estava ali.";
const LONG = `Começo longo de uma nota sobre as trevas. ${"Cada frase inventada acrescenta mais uma linha a esta nota. ".repeat(
	10,
)}Fim da nota longa.`;
const OVERVIEW = "Sobre o capítulo todo: começa nas trevas e termina bem.";
const OLD = "Nota de um ano que já passou.";

const PANEL = '[data-testid="comments-sidebar"]';
const LIST = '[aria-label="Lista de comentários"]';
const noteCard = (id: string) => `[data-testid="community-comment-${id}"]`;
const inPanel = (id: string) => `${LIST} [data-comment-id="${id}"]`;
const MORE = '[data-testid="note-expand"]';

const ids: Record<string, string> = {};

const seed = (
	name: string,
	username: string,
	verseNumber: number,
	text: string,
	extra: Record<string, unknown> = {},
) =>
	cy
		.task<{ id: string }>("db:seedComment", {
			username,
			abbrev: "gn",
			chapter: 1,
			verseNumber,
			bookReference: `Gn 1:${verseNumber}`,
			text,
			...extra,
		})
		.then(({ id }) => {
			ids[name] = id;
		});

/** The server's page looks the same before React takes it over. */
const hydrated = () =>
	cy.get("#main-content").should(($main) => {
		const taken = Object.keys($main[0]).some((key) =>
			key.startsWith("__reactFiber"),
		);
		expect(taken, "hydrated").to.eq(true);
	});

/** The top of the comment is inside the part of the list on screen. */
const shouldBeInView = (id: string) =>
	cy.get(LIST).should(($list) => {
		const list = $list[0].getBoundingClientRect();
		const found = $list[0].querySelector(`[data-comment-id="${id}"]`);
		const top = found?.getBoundingClientRect().top ?? -1;
		expect(top, "top of the comment").to.be.within(
			list.top - 1,
			list.bottom - 40,
		);
	});

beforeEach(() => {
	cy.resetDb();
	cy.seedDb({
		users: [marta, noemi, nova],
		books: [bookFixture.book],
		verses: bookFixture.verses,
		communities: [
			{
				slug: "vigias",
				name: "Vigias da Manhã",
				createdBy: marta.username,
				memberCount: 2,
			},
		],
		communityMemberships: [
			{
				username: marta.username,
				communitySlug: "vigias",
				status: "approved",
				role: "moderator",
			},
			{ username: noemi.username, communitySlug: "vigias", status: "approved" },
		],
	});
	seed("short", "noemi", 1, SHORT, { tags: ["exegese"] });
	seed("long", "noemi", 2, LONG);
	seed("overview", "marta", 1, OVERVIEW, { onTitle: true });
	seed("old", "marta", 3, OLD, { createdAt: "2025-03-02T15:00:00.000Z" });
});

describe("A note of a group", () => {
	it("says who wrote it, in which category, when and where", () => {
		cy.visit(PAGE);

		cy.get(noteCard(ids.short))
			.should("contain.text", "noemi")
			.and("contain.text", "Exegese")
			.and("contain.text", SHORT);
		cy.get(noteCard(ids.short))
			.contains("a", "Gn 1:1, abrir este comentário")
			.should("have.attr", "href", `/verses/gn/1?c=${ids.short}#1`);
		cy.get(noteCard(ids.overview))
			.contains("a", "Gn 1 (capítulo), abrir este comentário")
			.should("have.attr", "href", `/verses/gn/1?c=${ids.overview}`);
		cy.get(noteCard(ids.old)).should("contain.text", "02/03/2025");
	});

	it("opens a long one in place, and closes it again", () => {
		cy.visit(PAGE);
		hydrated();

		cy.get(`${noteCard(ids.short)} ${MORE}`).should("not.exist");
		const text = `${noteCard(ids.long)} [data-testid="note-text"]`;
		cy.get(text)
			.invoke("height")
			.then((clipped) => {
				cy.get(`${noteCard(ids.long)} ${MORE}`)
					.should("have.text", "Ler mais")
					.and("have.attr", "aria-expanded", "false")
					.click();
				cy.get(text)
					.invoke("height")
					.should("be.greaterThan", Number(clipped) * 2);
				cy.get(`${noteCard(ids.long)} ${MORE}`)
					.should("have.text", "Ler menos")
					.and("have.attr", "aria-expanded", "true")
					.click();
				cy.get(text).invoke("height").should("eq", clipped);
			});
	});

	it("takes the reader to that comment in the chapter", () => {
		cy.visit(PAGE);
		hydrated();

		cy.get(noteCard(ids.short)).contains("a", "abrir este comentário").click();

		cy.location("pathname").should("eq", "/verses/gn/1");
		cy.get(inPanel(ids.short)).should("contain.text", SHORT);
		cy.location("search").should("eq", "");
		cy.location("hash").should("eq", "#1");

		// Back closes the comments and stays on the chapter.
		cy.go("back");
		cy.get(PANEL).should("not.exist");
		cy.location("pathname").should("eq", "/verses/gn/1");
		cy.location("search").should("eq", "");
	});

	it("opens the comments of the whole chapter for one about it", () => {
		cy.visit(PAGE);
		hydrated();

		cy.get(noteCard(ids.overview))
			.contains("a", "abrir este comentário")
			.click();

		cy.get(inPanel(ids.overview)).should("contain.text", OVERVIEW);
		cy.get(PANEL).should("contain.text", "Gênesis 1");
		cy.location("search").should("eq", "");
	});
});

describe("Arriving at one comment", () => {
	it("scrolls the list down to it", () => {
		for (let number = 1; number <= 8; number += 1) {
			seed(`newer${number}`, "noemi", 3, `${number}. ${LONG}`);
		}
		cy.visit(`/verses/gn/1?c=${ids.old}#3`);

		cy.get(inPanel(ids.old)).should("exist");
		shouldBeInView(ids.old);
	});

	it("opens the comments and nothing else when it is not there", () => {
		cy.visit("/verses/gn/1?c=ffffffffffffffffffffffff#1");

		cy.get(PANEL).should("contain.text", SHORT);
		cy.location("search").should("eq", "");
	});

	it("keeps the tour of the chapter for another time", () => {
		cy.loginAs(nova.email, nova.password);
		cy.visit(`/verses/gn/1?c=${ids.short}#1`);

		cy.get(inPanel(ids.short)).should("contain.text", SHORT);
		cy.get(".driver-popover").should("not.exist");

		// A plain visit to the chapter still brings it.
		cy.visit("/verses/gn/1");
		cy.get(".driver-popover").should("be.visible");
	});

	it("leaves the chapter as it is without a connection", () => {
		cy.visit(`/verses/gn/1?c=${ids.short}#1`, {
			onBeforeLoad(win) {
				Object.defineProperty(win.navigator, "onLine", { get: () => false });
			},
		});
		hydrated();

		cy.wait(500);
		cy.get(PANEL).should("not.exist");
	});
});
