/**
 * What a reader sees after moderation and editing:
 *  - the verification seal belongs to the text that was verified;
 *  - a comment hidden by moderation is not shown inside discussions, even
 *    after it is deleted, nor to visitors elsewhere;
 *  - the API applies the same size limits as the screens, and older threads
 *    can still be edited.
 *
 * All names and texts are invented.
 */

import users from "../fixtures/users.json";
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

const NOTICE = "Este comentário foi ocultado pela moderação.";
const PANEL = '[data-testid="comments-sidebar"]';
const SEAL = '[title="Verificado por @mod"]';
// Long enough for the reader's editor to accept it again.
const TEXT = "Nota inventada para este teste sobre a luz do primeiro dia. "
	.repeat(4)
	.trim();
const EXCERPT = "Nota inventada";
const TITLE = "Conversa inventada";
// The opening message, which is what the home card shows.
const OPENING = "O que este trecho ensina?";

type Account = { email: string; password: string };

function signIn(account: Account) {
	cy.clearCookies();
	cy.loginAs(account.email, account.password);
}

function seedAliceComment(extra: Record<string, unknown> = {}) {
	return cy
		.task<{ id: string }>("db:seedComment", {
			username: "alice",
			abbrev: "gn",
			chapter: 1,
			verseNumber: 1,
			text: TEXT,
			tags: ["devocional"],
			...extra,
		})
		.its("id");
}

/** Bob opens a thread quoting the start of the comment, and answers it. */
function openThread(commentId: string) {
	signIn(users.bob);
	return cy
		.request<{ _id: string }>("POST", "/api/discussion/gn", {
			commentId,
			title: TITLE,
			body: OPENING,
			quoteStart: 0,
			quoteEnd: EXCERPT.length,
		})
		.then((res) => {
			cy.request("PATCH", `/api/discussion/gn/${res.body._id}`, {
				text: "Uma resposta inventada.",
			});
			return cy.wrap(res.body._id);
		});
}

function moderate(commentId: string, action: "hide" | "unhide") {
	signIn(users.mod);
	cy.request("PATCH", `/api/comments/${commentId}`, { action })
		.its("status")
		.should("eq", 200);
	signIn(users.bob);
}

/** The author rewrites the comment while another screen stays open. */
function rewriteBehindTheScreen(commentId: string, then: Account) {
	signIn(users.alice);
	cy.request("PATCH", `/api/comments/${commentId}`, {
		text: `${TEXT} Frase nova.`,
		tags: ["devocional"],
	})
		.its("status")
		.should("eq", 200);
	signIn(then);
}

function toggleSealInReader(commentId: string, label: string) {
	cy.get(`[data-testid="comment-menu-${commentId}"]`).click();
	cy.get(`[data-testid="mod-verify-${commentId}"]`)
		.should("contain", label)
		.click();
}

function openChapterPanel() {
	cy.get("li#1 button").first().click();
}

function editInReader(commentId: string) {
	cy.get(`[data-testid="comment-menu-${commentId}"]`).click();
	cy.contains('[role="menuitem"]', "Editar").click();
}

const editor = () => cy.contains("p", "Editando").parent();

function saveEdit() {
	editor().contains("button", "Salvar").click();
	cy.contains("p", "Editando").should("not.exist");
}

beforeEach(() => {
	cy.resetDb();
	cy.seedDb({
		users: [users.alice, users.bob, users.mod].map((user) => ({
			...user,
			tutorialsCompleted: TOURS,
		})),
		books: [bookFixture.book],
		verses: bookFixture.verses,
	});
});

describe("Verification seal", () => {
	it("stays when only the categories change and goes when the text changes", () => {
		seedAliceComment({ verified: true, verifiedBy: "mod" }).then((id) => {
			signIn(users.alice);
			cy.visit("/verses/gn/1");
			openChapterPanel();
			cy.get(PANEL).find(SEAL).should("exist");

			editInReader(id);
			editor().contains("button", "Pessoal").click();
			saveEdit();
			cy.get(PANEL).contains("Pessoal").should("exist");
			cy.get(PANEL).find(SEAL).should("exist");

			editInReader(id);
			editor().find("textarea").type(" Frase nova.");
			saveEdit();
			cy.get(PANEL).contains("Frase nova.").should("exist");
			cy.get(PANEL).find(SEAL).should("not.exist");

			cy.reload();
			openChapterPanel();
			cy.get(PANEL).contains("Frase nova.").should("exist");
			cy.get(PANEL).find(SEAL).should("not.exist");
		});
	});
});

describe("A moderator's screen that is older than the text", () => {
	it("removing the seal does not put it back", () => {
		seedAliceComment({ verified: true, verifiedBy: "mod" }).then((id) => {
			signIn(users.mod);
			cy.visit("/verses/gn/1");
			openChapterPanel();
			cy.get(PANEL).find(SEAL).should("exist");

			rewriteBehindTheScreen(id, users.mod);
			toggleSealInReader(id, "Remover verificação");
			cy.contains("Verificação removida.").should("be.visible");

			cy.reload();
			openChapterPanel();
			cy.get(PANEL).contains("Frase nova.").should("exist");
			cy.get(PANEL).find(SEAL).should("not.exist");
		});
	});

	it("does not verify a text that was not on it", () => {
		seedAliceComment().then((id) => {
			signIn(users.mod);
			cy.visit("/verses/gn/1");
			openChapterPanel();
			cy.get(PANEL).contains(EXCERPT).should("exist");

			rewriteBehindTheScreen(id, users.mod);
			toggleSealInReader(id, "Verificar");
			cy.contains("O comentário mudou depois que esta tela foi aberta").should(
				"be.visible",
			);

			cy.reload();
			openChapterPanel();
			cy.get(PANEL).contains("Frase nova.").should("exist");
			cy.get(PANEL).find(SEAL).should("not.exist");
			// Read now, so it can be verified.
			toggleSealInReader(id, "Verificar");
			cy.get(PANEL).find(SEAL).should("exist");
		});
	});
});

describe("A comment hidden by moderation", () => {
	it("is replaced by a notice inside its discussion, until it is shown again", () => {
		seedAliceComment().then((commentId) => {
			openThread(commentId).then((discussionId) => {
				moderate(commentId, "hide");

				cy.visit(`/discussion/gn/${discussionId}`);
				cy.get('[data-testid="discussion-quote"]').should("contain", NOTICE);
				cy.contains(EXCERPT).should("not.exist");
				cy.contains("a", "ver comentário").should("not.exist");

				cy.visit("/home");
				cy.contains("button", "Discussões ativas").click();
				cy.contains(OPENING).should("be.visible");
				cy.contains(NOTICE).should("be.visible");
				cy.contains(EXCERPT).should("not.exist");

				moderate(commentId, "unhide");
				cy.visit(`/discussion/gn/${discussionId}`);
				cy.get('[data-testid="discussion-quote"]').should("contain", EXCERPT);
				cy.contains(NOTICE).should("not.exist");
			});
		});
	});

	it("leaves 'Citado em' and the printed chapter once it is hidden", () => {
		const citing = () =>
			cy
				.request<{ citations: unknown[] }>("/api/comments/citing/gn/1/2")
				.its("body.citations");
		seedAliceComment({ verseNumber: 3, text: `${TEXT} Veja Gn 1:2.` }).then(
			(commentId) => {
				citing().should("have.length", 1);
				cy.visit("/verses/gn/1/imprimir");
				cy.contains(EXCERPT).should("exist");

				moderate(commentId, "hide");

				citing().should("have.length", 0);
				cy.visit("/verses/gn/1/imprimir");
				cy.contains("h1", "Gênesis").should("be.visible");
				cy.contains(EXCERPT).should("not.exist");
			},
		);
	});

	it("stays out of its discussion after its author deletes it", () => {
		seedAliceComment().then((commentId) => {
			openThread(commentId).then((discussionId) => {
				moderate(commentId, "hide");
				signIn(users.alice);
				cy.request("DELETE", `/api/comments/${commentId}`)
					.its("status")
					.should("eq", 200);
				signIn(users.bob);

				cy.visit(`/discussion/gn/${discussionId}`);
				cy.get('[data-testid="discussion-quote"]').should("contain", NOTICE);
				cy.contains(EXCERPT).should("not.exist");
				cy.contains("a", "ver comentário").should("not.exist");
			});
		});
	});

	it("is also masked in an older thread that only holds its text", () => {
		seedAliceComment().then((commentId) => {
			cy.task<{ id: string }>("db:seedLegacyDiscussion", {
				username: "bob",
				question: OPENING,
				verseText: TEXT,
			}).then(({ id }) => {
				signIn(users.bob);
				cy.visit(`/discussion/gn/${id}`);
				cy.get('[data-testid="discussion-quote"]').should("contain", EXCERPT);

				moderate(commentId, "hide");
				cy.visit(`/discussion/gn/${id}`);
				cy.get('[data-testid="discussion-quote"]').should("contain", NOTICE);
				cy.contains(EXCERPT).should("not.exist");
			});
		});
	});

	it("is not shown to visitors anywhere else", () => {
		seedAliceComment().then((commentId) => {
			cy.visit("/");
			cy.contains(EXCERPT).should("exist");
			cy.request(`/c/${commentId}`).its("status").should("eq", 200);

			moderate(commentId, "hide");
			cy.clearCookies();

			cy.visit("/");
			cy.contains(EXCERPT).should("not.exist");
			cy.request("/api/comments").its("body").should("deep.equal", []);
			for (const url of [`/c/${commentId}`, `/api/og/comment/${commentId}`]) {
				cy.request({ url, failOnStatusCode: false }).then((res) => {
					expect(res.status, url).to.eq(404);
					expect(String(res.body), url).not.to.contain(EXCERPT);
				});
			}
		});
	});

	it("keeps its threads listed but takes no new one", () => {
		seedAliceComment().then((commentId) => {
			openThread(commentId).then(() => {
				moderate(commentId, "hide");

				cy.visit(`/discussion/gn/comment/${commentId}`);
				cy.get('[data-testid="comment-snapshot"]').should("have.text", NOTICE);
				cy.contains(TITLE).should("be.visible");
				cy.contains(EXCERPT).should("not.exist");
				cy.contains("a", "ver comentário").should("not.exist");
				cy.get('[data-testid="new-discussion"]').should("not.exist");

				cy.visit(`/discussion/gn/new?commentId=${commentId}`);
				cy.location("pathname").should("eq", "/discussion/gn");

				cy.request({
					method: "POST",
					url: "/api/discussion/gn",
					body: { commentId, title: "Outra conversa", body: "Mais um ponto." },
					failOnStatusCode: false,
				})
					.its("status")
					.should("eq", 404);
			});
		});
	});
});

describe("Size limits on the API", () => {
	it("refuses an answer longer than the screen allows", () => {
		seedAliceComment().then((commentId) => {
			openThread(commentId).then((discussionId) => {
				cy.request({
					method: "PATCH",
					url: `/api/discussion/gn/${discussionId}`,
					body: { text: "a".repeat(1001) },
					failOnStatusCode: false,
				})
					.its("status")
					.should("eq", 400);
			});
		});
	});
});

describe("A thread from before titles", () => {
	const QUESTION = "Uma pergunta inventada e bem comprida. ".repeat(6).trim();

	it("can have its message edited", () => {
		cy.task<{ id: string }>("db:seedLegacyDiscussion", {
			username: "bob",
			question: QUESTION,
		}).then(({ id }) => {
			signIn(users.bob);
			cy.visit(`/discussion/gn/${id}`);
			cy.get('[data-testid="discussion-edit"]').click();
			cy.get('[data-testid="discussion-edit-title"]').should(
				"have.value",
				QUESTION.slice(0, 140),
			);
			cy.get('[data-testid="discussion-edit-body"]')
				.clear()
				.type("Mensagem nova.");
			cy.get('[data-testid="discussion-edit-save"]').click();

			cy.contains("Discussão atualizada.").should("be.visible");
			cy.get('[data-testid="discussion-body"]').should(
				"have.text",
				"Mensagem nova.",
			);
		});
	});
});
