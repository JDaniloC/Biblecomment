/// <reference types="cypress" />
/**
 * How the two comment editors look: the title of the profile's edit window in
 * the dark theme, and the footer of the reader's composer on a phone and on
 * desktop. Every sentence here is invented.
 */

import users from "../fixtures/users.json";
import bookFixture from "../fixtures/book-gn.json";

const TEXT = "Uma frase inventada apenas para o teste. ".repeat(6).trim();

function visit(path: string, theme: "light" | "dark" = "light") {
	cy.visit(path, {
		onBeforeLoad(win) {
			win.localStorage.setItem("theme", theme);
			win.localStorage.setItem(
				"tutorialsCompleted",
				JSON.stringify(["chapter-v1", "profile-v1"]),
			);
		},
	});
}

/** WCAG luminance of any CSS colour: Tailwind v4 computes to lab()/oklch(). */
function luminance(doc: Document, color: string): number {
	const context = doc
		.createElement("canvas")
		.getContext("2d") as CanvasRenderingContext2D;
	context.fillStyle = color;
	context.fillRect(0, 0, 1, 1);
	const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].map((value) => {
		const channel = value / 255;
		return channel <= 0.04045
			? channel / 12.92
			: ((channel + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function openComposer() {
	visit("/verses/gn/1");
	cy.get("li#1 button").first().click();
	cy.contains("button", "Comentar").click();
}

/** Where the footer of the composer and its two buttons ended up. */
function footerBoxes($publish: JQuery<HTMLElement>) {
	const footer = $publish[0].parentElement as HTMLElement;
	const cancel = footer.querySelector("button") as HTMLElement;
	return {
		footer: footer.getBoundingClientRect(),
		cancel: cancel.getBoundingClientRect(),
		publish: $publish[0].getBoundingClientRect(),
	};
}

beforeEach(() => {
	cy.resetDb();
	cy.seedDb({
		users: [users.alice],
		books: [bookFixture.book],
		verses: bookFixture.verses,
	});
	cy.loginAs(users.alice.email, users.alice.password);
});

describe("The profile's edit window", () => {
	it("has a readable title in the dark theme", () => {
		cy.task("db:seedComment", {
			username: "alice",
			abbrev: "gn",
			chapter: 1,
			verseNumber: 1,
			bookReference: "Gn 1:1",
			text: TEXT,
			tags: ["devocional"],
		});
		visit("/profile?tab=comments", "dark");
		cy.contains("button", "Editar").click();
		cy.get("html").should("have.class", "dark");

		cy.contains('[role="dialog"] h2', "Editar comentário").should(($title) => {
			const title = $title[0];
			const doc = title.ownerDocument;
			const dialog = title.closest('[role="dialog"]') as HTMLElement;
			const text = luminance(doc, getComputedStyle(title).color);
			const surface = luminance(doc, getComputedStyle(dialog).backgroundColor);
			const contrast =
				(Math.max(text, surface) + 0.05) / (Math.min(text, surface) + 0.05);
			expect(contrast).to.be.at.least(4.5);
		});
	});
});

describe("The reader's composer footer", () => {
	it("shows the whole publish button on a phone, on its own line", () => {
		cy.viewport(375, 720);
		openComposer();

		cy.contains("button", "Publicar comentário").should(($publish) => {
			const { footer, cancel, publish } = footerBoxes($publish);
			expect(publish.right).to.be.closeTo(footer.right, 1);
			expect(publish.left).to.be.at.least(footer.left);
			expect(publish.top).to.be.at.least(cancel.bottom);
		});
	});

	it("keeps one line on desktop", () => {
		cy.viewport(1280, 720);
		openComposer();

		cy.contains("button", "Publicar comentário").should(($publish) => {
			const { footer, cancel, publish } = footerBoxes($publish);
			expect(publish.right).to.be.closeTo(footer.right, 1);
			expect(publish.top).to.be.lessThan(cancel.bottom);
		});
	});
});
