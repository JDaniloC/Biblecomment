/**
 * The moderation tab "Para revisar": first the comments that lost the seal
 * through an edit, beside the text that had been verified, then the other
 * comments without a seal. The kept text is for moderators only.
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

const VERIFIED =
	"A luz do primeiro dia lembra que a ordem vem antes do descanso.";
const EDITED =
	"A luz do primeiro dia lembra que a paciência vem antes do descanso.";
/** Only in the text that was verified: it must not leave moderation. */
const OLD_ONLY = "ordem vem";
const NEWER = "Nota inventada mais nova, ainda sem selo.";
const OLDER = "Nota inventada mais antiga, ainda sem selo.";
const BADGE = "Editado depois de verificado";

type Account = { email: string; password: string };

function signIn(account: Account) {
	cy.clearCookies();
	cy.loginAs(account.email, account.password);
}

function seedComment(extra: Record<string, unknown>) {
	return cy
		.task<{ id: string }>("db:seedComment", {
			username: "alice",
			abbrev: "gn",
			chapter: 1,
			verseNumber: 1,
			text: VERIFIED,
			...extra,
		})
		.its("id");
}

/**
 * Alice rewrites her comment through the API, as the editor does, from her own
 * device: a page open here keeps its account.
 */
function rewrite(id: string, text: string) {
	cy.requestAs(users.alice, "PATCH", `/api/comments/${id}`, {
		text,
		tags: ["devocional"],
	})
		.its("status")
		.should("eq", 200);
}

/** A verified comment, older than every other one, that alice then edits. */
function seedEdited() {
	return seedComment({
		verified: true,
		verifiedBy: "mod",
		createdAt: "2023-01-01T12:00:00.000Z",
	}).then((id) => {
		rewrite(id, EDITED);
		return cy.wrap(id);
	});
}

function openQueue() {
	signIn(users.mod);
	cy.visit("/admin/moderation?tab=review");
}

const item = (id: string) => cy.get(`[data-testid="review-item-${id}"]`);
const items = () => cy.get('[data-testid^="review-item-"]');
const tab = () => cy.get('[data-testid="tab-review"]');
const kept = () => cy.task<string[]>("db:verifiedTexts");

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

describe("Para revisar", () => {
	const ids: Record<string, string> = {};

	beforeEach(() => {
		seedEdited().then((id) => (ids.edited = id));
		seedComment({
			username: "bob",
			text: OLDER,
			createdAt: "2024-01-01T12:00:00.000Z",
		}).then((id) => (ids.older = id));
		seedComment({
			username: "bob",
			text: NEWER,
			createdAt: "2025-06-01T12:00:00.000Z",
		}).then((id) => (ids.newer = id));
		seedComment({ username: "bob", text: "Já tem selo.", verified: true });
		seedComment({
			username: "bob",
			text: "Oculto pela moderação.",
			hiddenReason: "moderator",
		});
	});

	it("shows the edited comment first, then the others newest first", () => {
		signIn(users.mod);
		cy.visit("/admin/moderation");
		tab().should("contain.text", "Para revisar").and("contain.text", "(3)");
		tab().click();
		cy.location("search").should("include", "tab=review");

		items().should(($items) => {
			expect([...$items].map((el) => el.dataset.testid)).to.deep.eq(
				[ids.edited, ids.newer, ids.older].map((id) => `review-item-${id}`),
			);
		});
		cy.get('[data-testid="review-summary"]').should(
			"have.text",
			"1 editado depois de verificado · 2 outros sem selo",
		);
		cy.contains("Já tem selo.").should("not.exist");
		cy.contains("Oculto pela moderação.").should("not.exist");

		item(ids.edited).within(() => {
			cy.contains(BADGE).should("be.visible");
			cy.contains("Como estava quando foi verificado").should("be.visible");
			cy.get('[data-testid="review-now"]').should("have.text", EDITED);
			cy.get('[data-testid="review-now"] ins').should("have.text", "paciência");
			cy.get('[data-testid="review-before"]').should("have.text", VERIFIED);
			cy.get('[data-testid="review-before"] del').should("have.text", "ordem");
		});
		item(ids.newer).within(() => {
			cy.contains(NEWER).should("be.visible");
			cy.contains(BADGE).should("not.exist");
			cy.contains("Como estava quando foi verificado").should("not.exist");
		});
	});

	it("takes a verified comment out of the list and erases the kept text", () => {
		openQueue();
		kept().should("deep.eq", [VERIFIED]);

		item(ids.edited).contains("button", "Verificar").click();
		item(ids.edited).should("not.exist");
		tab().should("contain.text", "(2)");
		kept().should("deep.eq", []);

		item(ids.newer).contains("button", "Verificar").click();
		item(ids.older).contains("button", "Verificar").click();
		items().should("not.exist");
		tab().should("contain.text", "(0)");
		cy.contains("Nenhum comentário esperando revisão.").should("be.visible");
	});

	it("keeps the count right when the seal is given in the other tab", () => {
		openQueue();
		tab().should("contain.text", "(3)");

		cy.get('[data-testid="tab-comments"]').click();
		cy.contains('[role="tabpanel"] div.rounded-lg', NEWER)
			.contains("button", "Verificar")
			.click();

		tab().should("contain.text", "(2)").click();
		item(ids.newer).should("not.exist");
		item(ids.edited).should("be.visible");
	});

	it("asks to read again when the text changed, still comparing with the verified one", () => {
		openQueue();
		item(ids.edited).should("be.visible");

		rewrite(ids.edited, `${EDITED} Mais uma frase.`);
		item(ids.edited).contains("button", "Verificar").click();

		cy.contains("O comentário mudou").should("be.visible");
		item(ids.edited).within(() => {
			cy.get('[data-testid="review-now"]').should(
				"contain.text",
				"Mais uma frase.",
			);
			cy.get('[data-testid="review-before"]').should("have.text", VERIFIED);
		});
		kept().should("deep.eq", [VERIFIED]);
	});

	it("fits a phone", () => {
		cy.viewport(375, 740);
		openQueue();
		item(ids.edited).contains("button", "Verificar").should("be.visible");
		tab().should("be.visible");
		cy.document().then((doc) => {
			expect(doc.documentElement.scrollWidth).to.be.at.most(375);
		});
	});
});

describe("Para revisar — what is hard to see", () => {
	it("says so when only line breaks changed", () => {
		const flat = "Primeira ideia inventada. Segunda ideia inventada.";
		seedComment({ text: flat, verified: true }).then((id) => {
			rewrite(id, flat.replace(". S", ".\n\nS"));
			openQueue();
			item(id)
				.contains("Só mudaram espaços ou quebras de linha.")
				.should("be.visible");
		});
	});

	// 40 characters with nowhere to break, the longest name there can be.
	const LONG_NAME = "maria_aparecida_dos_santos_oliveira_2024";

	it("keeps everything inside the card at 320px with large text", () => {
		seedComment({
			username: LONG_NAME,
			bookReference: "Lamentações de Jeremias 3:22",
			verified: true,
		}).then((id) => {
			// Edited in the database, as that author has no session here.
			cy.task("db:keepVerifiedText", { id, text: VERIFIED, newText: EDITED });
			cy.viewport(320, 640);
			signIn(users.mod);
			cy.visit("/admin/moderation?tab=review", {
				// The largest step of the site's own text size control.
				onBeforeLoad: (win) => win.localStorage.setItem("bc-text-scale", "1.4"),
			});
			item(id)
				.contains(BADGE)
				.should(($badge) => {
					const badge = $badge[0];
					expect(badge.scrollHeight, "badge text fits its pill").to.be.at.most(
						badge.clientHeight + 1,
					);
				});
			item(id).should(($card) => {
				const right = $card[0].getBoundingClientRect().right;
				$card.find("a, span, p, button").each((_, el) => {
					expect(
						el.getBoundingClientRect().right,
						el.textContent ?? "",
					).to.be.at.most(right + 1);
				});
			});
		});
	});
});

describe("Para revisar — a long list", () => {
	it("loads the rest on request, without repeating a comment", () => {
		seedEdited();
		for (let i = 1; i <= 22; i++) {
			seedComment({
				username: "bob",
				text: `Nota inventada número ${i}.`,
				createdAt: new Date(Date.UTC(2025, 0, i)).toISOString(),
			});
		}
		openQueue();
		tab().should("contain.text", "(23)");
		items().should("have.length", 20);

		cy.contains('[role="tabpanel"] button', "Carregar mais").click();

		items().should(($items) => {
			expect(new Set([...$items].map((el) => el.dataset.testid)).size).to.eq(
				23,
			);
			expect($items).to.have.length(23);
		});
		cy.contains('[role="tabpanel"] button', "Carregar mais").should(
			"not.exist",
		);
	});
});

describe("The text that had been verified", () => {
	it("is refused to visitors and to readers", () => {
		seedEdited();
		cy.clearCookies();
		cy.request({ url: "/api/moderation/review", failOnStatusCode: false })
			.its("status")
			.should("eq", 403);
		signIn(users.alice);
		cy.request({ url: "/api/moderation/review", failOnStatusCode: false })
			.its("status")
			.should("eq", 403);

		signIn(users.mod);
		cy.request({
			url: "/api/moderation/review?cursorGroup=edited&cursorAt=ontem&cursorId=1",
			failOnStatusCode: false,
		})
			.its("status")
			.should("eq", 400);
	});

	it("is in no page or response that shows the comment", () => {
		seedEdited().then((id) => {
			// `shows` proves the address does return the comment being checked.
			const addresses = [
				{ url: "/api/comments/chapter/gn/1", shows: true },
				{ url: "/api/comments/chapter/gn/1/1", shows: true },
				{ url: "/api/comments?pages=1", shows: true },
				{ url: "/api/feed/recent", shows: true },
				{ url: "/api/users/alice/comments", shows: true },
				{
					url: `/api/search?q=${encodeURIComponent("paciência")}`,
					shows: true,
				},
				{ url: `/c/${id}`, shows: true },
				{ url: "/verses/gn/1/imprimir", shows: true },
				{ url: "/verses/gn/1", shows: false },
				{ url: "/u/alice", shows: false },
			];
			for (const account of [null, users.bob, users.mod]) {
				cy.clearCookies();
				if (account) signIn(account);
				for (const { url, shows } of addresses) {
					cy.request(url).then(({ body }) => {
						const text = typeof body === "string" ? body : JSON.stringify(body);
						expect(text, url).not.to.contain(OLD_ONLY);
						expect(text, url).not.to.contain("textWhenVerified");
						if (shows) expect(text, url).to.contain("paciência");
					});
				}
			}
			// Nor in the moderator's other lists and files.
			signIn(users.mod);
			for (const url of ["/api/moderation/comments", "/api/backup/comments"]) {
				cy.request(url).then(({ body }) => {
					const text = typeof body === "string" ? body : JSON.stringify(body);
					expect(text, url).to.contain("paciência");
					expect(text, url).not.to.contain(OLD_ONLY);
				});
			}
		});
	});

	it("is in the author's own data export", () => {
		seedEdited().then((id) => {
			signIn(users.alice);
			cy.request("/api/users/me/export").then(({ body }) => {
				const dump = typeof body === "string" ? JSON.parse(body) : body;
				expect(dump.comments).to.have.length(1);
				expect(dump.comments[0]).to.include({
					_id: id,
					text: EDITED,
					textWhenVerified: VERIFIED,
				});
			});
		});
	});

	it("goes with the comment", () => {
		seedEdited().then((id) => {
			kept().should("deep.eq", [VERIFIED]);
			signIn(users.alice);
			cy.request("DELETE", `/api/comments/${id}`);
			kept().should("deep.eq", []);
		});
	});

	it("goes with the account, and the comment waits without it", () => {
		seedEdited().then((id) => {
			signIn(users.alice);
			cy.request({
				method: "DELETE",
				url: "/api/users",
				body: { email: users.alice.email },
			})
				.its("status")
				.should("eq", 200);
			kept().should("deep.eq", []);

			openQueue();
			item(id).within(() => {
				cy.contains("[usuário removido]").should("be.visible");
				cy.contains(BADGE).should("not.exist");
			});
		});
	});

	it("is mentioned in the privacy policy", () => {
		cy.visit("/privacy");
		cy.contains(
			"guardamos o texto que havia sido verificado até que a moderação confira o comentário",
		).should("be.visible");
	});
});
