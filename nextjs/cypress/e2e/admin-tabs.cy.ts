/**
 * /admin/moderation uses 4 tabs (Reports / Para revisar / Comentários /
 * Usuários; "Para revisar" is covered by review-queue.cy.ts) with the Usuários tab listing all cadastros newest-first and offering
 * inline promote/demote.
 */
import users from "../fixtures/users.json";
import bookFixture from "../fixtures/book-gn.json";

describe("Admin moderation — tabs + user listing", () => {
	beforeEach(() => {
		cy.resetDb();
		cy.seedDb({
			users: [users.alice, users.bob, users.mod].map((u) => ({
				...u,
				tutorialsCompleted: ["chapter-v1"],
			})),
			books: [bookFixture.book],
			verses: bookFixture.verses,
		});
		cy.loginAs(users.mod.email, users.mod.password);
		cy.visit("/admin/moderation");
	});

	it("renders four tabs and Reports is selected by default", () => {
		cy.get("[data-testid='tab-reports']").should(
			"have.attr",
			"aria-selected",
			"true",
		);
		cy.get("[data-testid='tab-review']").should(
			"have.attr",
			"aria-selected",
			"false",
		);
		cy.get("[data-testid='tab-comments']").should(
			"have.attr",
			"aria-selected",
			"false",
		);
		cy.get("[data-testid='tab-users']").should(
			"have.attr",
			"aria-selected",
			"false",
		);
		cy.contains("h1", "Comentários reportados").should("be.visible");
	});

	it("switches tabs and persists the active tab in the URL", () => {
		cy.get("[data-testid='tab-users']").click();
		cy.get("[data-testid='tab-users']").should(
			"have.attr",
			"aria-selected",
			"true",
		);
		cy.contains("h2", "Usuários cadastrados").should("be.visible");
		cy.location("search").should("include", "tab=users");
	});

	it("lists every seeded user on the Usuários tab", () => {
		cy.get("[data-testid='tab-users']").click();
		cy.get("[data-testid='admin-user-alice']")
			.should("be.visible")
			.and("contain.text", "alice@");
		cy.get("[data-testid='admin-user-bob']").should("be.visible");
		cy.get("[data-testid='admin-user-mod']")
			.should("be.visible")
			.and("contain.text", "Moderador");
	});

	it("promotes a regular user to moderator inline", () => {
		cy.get("[data-testid='tab-users']").click();
		cy.get("[data-testid='admin-user-alice']").within(() => {
			cy.contains("button", "Promover").click();
		});
		// Confirm in the dialog — scope to the alertdialog so we don't match
		// the row's own "Promover" button (the centered modal overlaps it).
		cy.get('[role="alertdialog"]').contains("button", "Promover").click();
		cy.get("[data-testid='admin-user-alice']").should(
			"contain.text",
			"Moderador",
		);
	});

	it("disables a user inline and surfaces the Desativado badge", () => {
		cy.get("[data-testid='tab-users']").click();
		// Disable is a light action — no confirmation dialog.
		cy.get("[data-testid='disable-toggle-alice']").click();
		cy.get("[data-testid='user-disabled-badge-alice']").should("be.visible");
		cy.get("[data-testid='disable-toggle-alice']").should(
			"contain.text",
			"Reativar",
		);
	});

	it("deleting a user from the Usuários tab opens a confirmation dialog", () => {
		cy.get("[data-testid='tab-users']").click();
		cy.get("[data-testid='delete-user-alice']").click();
		cy.get('[role="alertdialog"]').should("be.visible");
		cy.contains("Excluir esta conta?").should("be.visible");
	});

	it("hides a comment from the Comentários tab (light action — no dialog)", () => {
		cy.task<{ id: string }>("db:seedComment", {
			username: "alice",
			abbrev: "gn",
			chapter: 1,
			verseNumber: 1,
			text: "comentário para ocultar pela UI de moderação",
		}).then(({ id }) => {
			cy.visit("/admin/moderation?tab=comments");
			cy.get(`[data-testid="hide-toggle-${id}"]`).should("be.visible").click();
			// The button flips to "Reexibir" once hidden — no confirm dialog.
			cy.get(`[data-testid="hide-toggle-${id}"]`).should(
				"contain.text",
				"Reexibir",
			);
		});
	});
});

describe("Admin moderation — the tab bar's width", () => {
	const TABS = ["reports", "review", "comments", "users"];

	beforeEach(() => {
		cy.resetDb();
		cy.seedDb({
			users: [users.alice, users.mod],
			books: [bookFixture.book],
			verses: bookFixture.verses,
		});
		cy.loginAs(users.mod.email, users.mod.password);
	});

	// The counts arrive after the page and widen their tabs.
	const loaded = () => {
		cy.get("[data-testid='tab-reports']").should("contain", "(0)");
		cy.get("[data-testid='tab-review']").should("contain", "(0)");
	};

	for (const width of [320, 375]) {
		it(`shows the four tabs side by side at ${width}px, nothing to scroll`, () => {
			cy.viewport(width, 740);
			cy.visit("/admin/moderation");
			loaded();

			cy.get("[role='tablist']").should(($list) => {
				const list = $list[0];
				expect(list.scrollWidth, "no sideways scroll").to.be.lte(
					list.clientWidth,
				);
				const page = list.ownerDocument.documentElement.clientWidth;
				const boxes = TABS.map((id) =>
					(
						list.querySelector(`[data-testid='tab-${id}']`) as Element
					).getBoundingClientRect(),
				);
				boxes.forEach((tab, i) => {
					expect(tab.left, `${TABS[i]} left`).to.be.gte(0);
					expect(tab.right, `${TABS[i]} right`).to.be.lte(page);
					expect(tab.top, `${TABS[i]} on the one line`).to.eq(boxes[0].top);
				});
			});
			cy.get("[data-testid='tab-users']").should("be.visible").click();
			cy.contains("h2", "Usuários cadastrados").should("be.visible");
		});
	}

	it("keeps them reachable with the text at 140%", () => {
		cy.viewport(320, 740);
		cy.visit("/admin/moderation", {
			onBeforeLoad(win) {
				win.localStorage.setItem("bc-text-scale", "1.4");
			},
		});
		loaded();

		cy.get("[role='tablist']").should(($list) => {
			const list = $list[0];
			expect(list.scrollWidth, "no sideways scroll").to.be.lte(
				list.clientWidth,
			);
		});
		cy.get("[data-testid='tab-users']").should("be.visible");
	});

	it("looks as before on a desktop", () => {
		cy.viewport(1280, 800);
		cy.visit("/admin/moderation");
		loaded();

		cy.get("[data-testid='tab-reports']")
			.should("have.css", "padding-left", "16px")
			.and("have.css", "font-size", "14px")
			.and("have.css", "display", "block");
		cy.get("[data-testid='tab-reports'] span").should(
			"have.css",
			"margin-left",
			"6px",
		);
		cy.get("[role='tablist']")
			.should("have.css", "flex-wrap", "nowrap")
			.and("have.css", "justify-content", "normal")
			.and("have.css", "column-gap", "4px");
		cy.get("[data-testid='tab-reports']").then(($first) => {
			const height = $first[0].getBoundingClientRect().height;
			cy.get("[data-testid='tab-users']").should(($last) => {
				expect($last[0].getBoundingClientRect().height).to.eq(height);
				expect(height, "one line of text").to.be.lessThan(45);
			});
		});
	});
});
