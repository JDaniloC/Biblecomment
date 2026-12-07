/// <reference types="cypress" />
/**
 * How the comment editors look: the profile's edit window and the reader's
 * editors in the dark theme (title, close button, the four categories), and the
 * footer of the reader's composer on a phone and on desktop. Every sentence here
 * is invented.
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

type Rgb = [number, number, number];

/** The colour seen when each layer is painted over the ones before it. */
function painted(doc: Document, ...layers: string[]): Rgb {
	const context = doc
		.createElement("canvas")
		.getContext("2d") as CanvasRenderingContext2D;
	layers.forEach((layer) => {
		context.fillStyle = layer;
		context.fillRect(0, 0, 1, 1);
	});
	const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
	return [r, g, b];
}

function ratio(a: Rgb, b: Rgb): number {
	const [hi, lo] = [a, b]
		.map((rgb) => {
			const [r, g, bl] = rgb.map((value) => {
				const channel = value / 255;
				return channel <= 0.04045
					? channel / 12.92
					: ((channel + 0.055) / 1.055) ** 2.4;
			});
			return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
		})
		.sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

/** The fills behind an element, from the page's dark blue up to its own. */
function fills(element: Element): string[] {
	const layers: string[] = [];
	for (let node: Element | null = element; node; node = node.parentElement) {
		layers.unshift(getComputedStyle(node).backgroundColor);
	}
	return ["#0f172a", ...layers];
}

/** How well an element's colour reads over what is behind it, dimming included. */
function readability(element: Element): number {
	const doc = element.ownerDocument;
	const behind = painted(doc, ...fills(element));
	let opacity = 1;
	for (let node: Element | null = element; node; node = node.parentElement) {
		opacity *= Number(getComputedStyle(node).opacity);
	}
	const ink = painted(doc, getComputedStyle(element).color);
	const seen = ink.map(
		(value, i) => value * opacity + behind[i] * (1 - opacity),
	) as Rgb;
	return ratio(seen, behind);
}

const CATEGORIES = ["Pessoal", "Devocional", "Inspirado", "Exegese"];

/**
 * Each category toggle reads well, its drawing and its name, and the selected
 * ones are told apart by their fill and frame.
 */
function expectReadableCategories(
	$toggles: JQuery<HTMLElement>,
	selected: string[],
) {
	expect($toggles).to.have.length(4);
	[...$toggles].forEach((toggle, i) => {
		const name = CATEGORIES[i];
		const on = selected.includes(name);
		const style = getComputedStyle(toggle);
		const filled = !/rgba\(0, 0, 0, 0\)|transparent/.test(
			style.backgroundColor,
		);
		expect(filled, `${name} filled`).to.eq(on);

		const drawing = toggle.querySelector(".bc-category-icon, .bc-category-dot");
		expect(drawing, `${name} drawing`).to.not.eq(null);
		if (drawing?.classList.contains("bc-category-dot")) {
			const doc = toggle.ownerDocument;
			const dot = painted(doc, getComputedStyle(drawing).backgroundColor);
			expect(
				ratio(dot, painted(doc, ...fills(toggle))),
				`${name} dot`,
			).to.be.at.least(4.5);
		} else {
			expect(readability(drawing as Element), `${name} drawing`).to.be.at.least(
				4.5,
			);
		}
		const label = toggle.querySelector(".bc-category-label");
		if (label) expect(readability(label), `${name} name`).to.be.at.least(4.5);
	});
}

function openComposer(theme: "light" | "dark" = "light") {
	visit("/verses/gn/1", theme);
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

describe("The editors' close button and categories", () => {
	const seed = () =>
		cy.task("db:seedComment", {
			username: "alice",
			abbrev: "gn",
			chapter: 1,
			verseNumber: 1,
			bookReference: "Gn 1:1",
			text: TEXT,
			tags: ["devocional"],
		});
	const CLOSE = '[role="dialog"] button[aria-label="Fechar"] svg';
	const TOGGLES = '[role="dialog"] .bc-category';

	function openEditWindow(theme: "light" | "dark") {
		seed();
		visit("/profile?tab=comments", theme);
		cy.contains("button", "Editar").click();
	}

	it("reads well in the dark theme's edit window", () => {
		openEditWindow("dark");

		cy.get(CLOSE).should(($x) => {
			expect(readability($x[0])).to.be.at.least(7);
		});
		cy.get(TOGGLES).should(($toggles) => {
			expectReadableCategories($toggles, ["Devocional"]);
		});
		cy.get(`${TOGGLES}[aria-label="Inspirado"]`).click();
		cy.get(`${TOGGLES}[aria-label="Devocional"]`).click();
		cy.get(TOGGLES).should(($toggles) => {
			expectReadableCategories($toggles, ["Inspirado"]);
		});
		cy.get('[role="dialog"] button[aria-label="Fechar"]').click();
		cy.get('[role="dialog"]').should("not.exist");
	});

	it("looks as before in the light theme's edit window", () => {
		openEditWindow("light");

		cy.get(CLOSE)
			.should("have.css", "color", "rgb(0, 0, 0)")
			.and("have.css", "width", "20px");
		cy.get(`${TOGGLES}[aria-label="Pessoal"]`)
			.should("have.css", "opacity", "0.4")
			.and("have.css", "color", "rgb(217, 119, 6)")
			.and("have.css", "border-top-width", "0px")
			.and("have.css", "background-color", "rgba(0, 0, 0, 0)");
		cy.get(`${TOGGLES}[aria-label="Devocional"]`)
			.should("have.css", "opacity", "1")
			.and("have.css", "color", "rgb(225, 29, 72)")
			.and("have.css", "background-color", "rgba(225, 29, 72, 0.08)");
	});

	it("reads well in the dark theme's chapter composer", () => {
		openComposer("dark");
		const toggles = () =>
			cy.get('[data-testid="comments-sidebar"] .bc-category');

		toggles().should(($toggles) => {
			expectReadableCategories($toggles, []);
		});
		toggles().contains("Pessoal").click();
		toggles().contains("Exegese").click();
		toggles().should(($toggles) => {
			expectReadableCategories($toggles, ["Pessoal", "Exegese"]);
		});
	});

	it("reads well in the dark theme's inline editor", () => {
		seed();
		visit("/verses/gn/1", "dark");
		cy.get("li#1 button").first().click();
		cy.get(
			'[data-testid="comments-sidebar"] [aria-label="Mais ações"]',
		).click();
		cy.contains('[role="menuitem"]', "Editar").click();

		cy.get('[data-testid="comments-sidebar"] .bc-category').should(
			($toggles) => {
				expectReadableCategories($toggles, ["Devocional"]);
			},
		);
	});

	it("still shows which are selected in high contrast", () => {
		const emulate = (value: "active" | "none") =>
			Cypress.automation("remote:debugger:protocol", {
				command: "Emulation.setEmulatedMedia",
				params: { features: [{ name: "forced-colors", value }] },
			});
		cy.wrap(null).then(() => emulate("active"));
		openEditWindow("dark");

		cy.get(TOGGLES).should(($toggles) => {
			const fill = (name: string) =>
				getComputedStyle($toggles.filter(`[aria-label="${name}"]`)[0])
					.backgroundColor;
			expect(fill("Devocional")).to.not.eq(fill("Pessoal"));
		});
		cy.wrap(null).then(() => emulate("none"));
	});

	it("clears the search with a button that shows in the dark theme", () => {
		visit("/search", "dark");
		cy.get("#search-input").type("princípio");

		cy.get('button[aria-label="Limpar busca"] svg').should(($x) => {
			expect(readability($x[0])).to.be.at.least(7);
		});
		cy.get('button[aria-label="Limpar busca"]').click();
		cy.get("#search-input").should("have.value", "");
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

describe("The composer's publish button while it cannot publish", () => {
	const button = () => cy.contains("button", "Publicar comentário");

	it("is a quiet dark button in the dark theme", () => {
		openComposer("dark");
		cy.get("html").should("have.class", "dark");

		button()
			.should("be.disabled")
			.and(($publish) => {
				const doc = $publish[0].ownerDocument;
				const style = getComputedStyle($publish[0]);
				const fill = luminance(doc, style.backgroundColor);
				const text = luminance(doc, style.color);
				expect(fill, "fill is dark").to.be.lessThan(0.05);
				expect(text, "label still shows").to.be.greaterThan(fill * 2);
				expect(text, "label is quiet").to.be.lessThan(0.25);
			});

		// Long enough to publish, it is the blue button of always.
		cy.get('[data-testid="comment-composer-textarea"]').type(TEXT, {
			delay: 0,
		});
		button()
			.should("be.enabled")
			.and("have.css", "background-color", "rgb(16, 117, 211)");
	});

	it("is as before in the light theme", () => {
		openComposer("light");

		button()
			.should("be.disabled")
			.and(($publish) => {
				const doc = $publish[0].ownerDocument;
				const style = getComputedStyle($publish[0]);
				// Tailwind's slate-100 and slate-400.
				expect(painted(doc, style.backgroundColor)).to.deep.eq([241, 245, 249]);
				expect(painted(doc, style.color)).to.deep.eq([144, 161, 185]);
			});
	});
});
