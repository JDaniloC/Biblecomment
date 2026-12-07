/// <reference types="cypress" />
/**
 * "Ajustes de leitura": the Aa button of the chapter header and what it changes
 * in the verses, the comment panel and the offline reader. Every sentence here
 * is invented.
 */

import users from "../fixtures/users.json";
import bookFixture from "../fixtures/book-gn.json";

const BUTTON = '[data-testid="reading-settings-button"]';
const DIALOG = '[role="dialog"]';
const PANEL = '[data-testid="comments-sidebar"]';
const VERSE = '[data-testid="verse-text"]';
const COLUMN = "main > div";
const SLIDER = `${DIALOG} input[type="range"]`;
const BIGGER = '[aria-label="Aumentar tamanho do texto"]';
const SMALLER = '[aria-label="Diminuir tamanho do texto"]';

const NOTE =
	"Anotação inventada para testar os ajustes de leitura neste versículo.";
const SEPIA = "rgb(242, 229, 203)";
const SEPIA_CARD = "rgb(248, 238, 217)";
const SEPIA_INK = "rgb(90, 77, 55)";
const WHITE = "rgb(255, 255, 255)";
const CLEAR = "rgba(0, 0, 0, 0)";
const DEVOTIONAL = "rgb(225, 29, 72)";
const ATTRIBUTES = ["font", "width", "paper", "align", "caps"].map(
	(name) => `data-bc-${name}`,
);

function visit(path = "/verses/gn/1", stored: Record<string, string> = {}) {
	cy.visit(path, {
		onBeforeLoad(win) {
			Object.entries(stored).forEach(([key, value]) => {
				win.localStorage.setItem(key, value);
			});
		},
	});
}

function openVerse(verseNumber: number) {
	cy.get(`li#${verseNumber} button`).first().click();
	cy.get(PANEL).should("be.visible");
}

function openSettings() {
	cy.get(BUTTON).click();
	cy.get(DIALOG).should("be.visible");
}

function closeSettings() {
	cy.get(DIALOG).find('[aria-label="Fechar"]').click();
	cy.get(DIALOG).should("not.exist");
}

/** Clicks the label, as a reader does: the radio itself is only for the eyes of assistive tech. */
function choose(group: string, option: string) {
	cy.contains(`${DIALOG} legend`, group)
		.parent()
		.contains("label", option)
		.click();
}

const radio = (name: string, value: string) =>
	cy.get(`${DIALOG} input[name="${name}"][value="${value}"]`);

const stored = (key: string) =>
	cy.window().its("localStorage").invoke("getItem", key);

function expectZoom(zoom: string) {
	cy.get("body").should("have.css", "zoom", zoom);
}

function expectNoAttributes() {
	cy.get("html").should(($html) => {
		ATTRIBUTES.forEach((name) => {
			expect($html[0].getAttribute(name), name).to.eq(null);
		});
	});
}

const noteParagraph = () => cy.contains(`${PANEL} p`, NOTE);

const cdp = (command: string, params: Record<string, unknown>) =>
	Cypress.automation("remote:debugger:protocol", { command, params });

const KEY_CODES = { Tab: 9, ArrowLeft: 37, ArrowRight: 39 };

/** A real key, so that the browser moves the slider and the focus itself. */
function pressKey(key: keyof typeof KEY_CODES) {
	const event = { key, code: key, windowsVirtualKeyCode: KEY_CODES[key] };
	return cy
		.wrap(null, { log: false })
		.then(() => cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", ...event }))
		.then(() => cdp("Input.dispatchKeyEvent", { type: "keyUp", ...event }));
}

/** The app's coordinates, moved to where Cypress draws the app. */
function onScreen(x: number, y: number) {
	const frame = window.top?.document.querySelector(
		"iframe.aut-iframe",
	) as HTMLIFrameElement;
	const box = frame.getBoundingClientRect();
	const drawn = box.width / frame.offsetWidth;
	return { x: box.left + x * drawn, y: box.top + y * drawn };
}

/** A real mouse. */
function mouse(type: string, x: number, y: number) {
	return cdp("Input.dispatchMouseEvent", {
		type,
		...onScreen(x, y),
		button: "left",
		buttons: type === "mouseReleased" ? 0 : 1,
		clickCount: 1,
	});
}

/** A real finger, put down at one point of the app and dragged to another. */
function swipe(from: [number, number], to: [number, number]) {
	const touch = (type: string, points: { x: number; y: number }[]) =>
		cdp("Input.dispatchTouchEvent", { type, touchPoints: points });
	const at = (done: number) =>
		onScreen(
			from[0] + (to[0] - from[0]) * done,
			from[1] + (to[1] - from[1]) * done,
		);
	cy.then(() => touch("touchStart", [at(0)]));
	for (let step = 1; step <= 10; step += 1) {
		cy.then(() => touch("touchMove", [at(step / 10)]));
		cy.wait(20, { log: false });
	}
	cy.then(() => touch("touchEnd", []));
}

const edges = (element: Element) => {
	const { left, top, width, height } = element.getBoundingClientRect();
	return [left, top, width, height].map(Math.round);
};

beforeEach(() => {
	cy.resetDb();
	cy.seedDb({
		users: [users.alice],
		books: [bookFixture.book],
		verses: bookFixture.verses,
	});
	cy.task("db:seedComment", {
		username: "alice",
		abbrev: "gn",
		chapter: 1,
		verseNumber: 1,
		bookReference: "Gn 1:1",
		text: NOTE,
		tags: ["devocional"],
	});
});

describe("Reading settings", () => {
	it("changes nothing until something is chosen", () => {
		visit();
		cy.get(BUTTON).should("be.visible").and("have.text", "Aa");
		expectNoAttributes();
		cy.get(VERSE)
			.first()
			.should("have.css", "text-transform", "none")
			.and("have.css", "text-align", "left")
			.and("have.css", "font-family")
			.and("include", "Merriweather");
		cy.get("main").should("have.css", "background-color", CLEAR);
		cy.get(COLUMN).should("have.css", "max-width", "680px");

		openVerse(1);
		cy.get(PANEL)
			.should("have.css", "width", "420px")
			.and("have.css", "background-color", WHITE);
		noteParagraph().should("have.css", "white-space", "pre-wrap");
		cy.get(`${PANEL} [data-testid="tag-badges"] > span`)
			.first()
			.should("have.css", "color", DEVOTIONAL);
	});

	it("restyles the verses and the comments at once, and keeps it after a reload", () => {
		cy.loginAs(users.alice.email, users.alice.password);
		visit();
		openVerse(1);
		openSettings();
		choose("Cor da página", "Sépia");
		choose("Fonte", "Com serifa");
		choose("Alinhamento", "Justificado");
		choose("Letras", "Maiúsculas");
		closeSettings();

		const restyled = () => {
			cy.get(VERSE)
				.first()
				.should("have.css", "text-transform", "uppercase")
				.and("have.css", "text-align", "justify")
				.and("have.css", "font-family")
				.and("include", "Lora");
			noteParagraph()
				.should("have.css", "text-transform", "uppercase")
				.and("have.css", "text-align", "justify")
				.and("have.css", "white-space", "pre-line")
				.and("have.css", "font-family")
				.and("include", "Lora");
			cy.get("main").should("have.css", "background-color", SEPIA);
			cy.get(PANEL).should("have.css", "background-color", SEPIA);
			noteParagraph()
				.parent()
				.parent()
				.should("have.css", "background-color", SEPIA_CARD);
			cy.get("li#2 button > span")
				.first()
				.should("have.css", "color", SEPIA_INK);
			// The category labels darken on paper.
			cy.get(`${PANEL} [data-testid="tag-badges"] > span`)
				.first()
				.should("not.have.css", "color", DEVOTIONAL);
			cy.get("header").first().should("have.css", "background-color", WHITE);
		};
		restyled();
		stored("bc:reading").should((raw) => {
			expect(JSON.parse(String(raw))).to.deep.equal({
				font: "serif",
				paper: "sepia",
				align: "justify",
				caps: true,
			});
		});

		cy.reload();
		openVerse(1);
		restyled();

		// The quoted verse follows; what is being typed does not.
		cy.contains(`${PANEL} button`, "Comentar").click();
		cy.contains(`${PANEL} p`, "1. No princípio").should(
			"have.css",
			"text-transform",
			"uppercase",
		);
		cy.get('[data-testid="comment-composer-textarea"]').should(
			"have.css",
			"text-transform",
			"none",
		);
	});

	it("is already applied when the header first appears", () => {
		cy.visit("/verses/gn/1", {
			onBeforeLoad(win) {
				win.localStorage.setItem("bc:reading", '{"paper":"sepia"}');
				win.localStorage.setItem("bc-text-scale", "1.2");
				const seen = win as unknown as { bcFirstPaint?: string[] };
				const observer = new win.MutationObserver(() => {
					if (!win.document.querySelector("header")) return;
					const root = win.document.documentElement;
					seen.bcFirstPaint = [
						root.getAttribute("data-bc-paper") ?? "",
						root.style.getPropertyValue("--bc-text-scale"),
					];
					observer.disconnect();
				});
				observer.observe(win.document, { childList: true, subtree: true });
			},
		});
		cy.window().its("bcFirstPaint").should("deep.equal", ["sepia", "1.2"]);
	});

	it("leaves the dark theme as it is, and brings the colour back in the light one", () => {
		visit("/verses/gn/1", { theme: "dark", "bc:reading": '{"paper":"sepia"}' });
		cy.get("html").should("have.class", "dark");
		cy.get("main").should("have.css", "background-color", CLEAR);
		openVerse(1);
		cy.get(PANEL).should("not.have.css", "background-color", SEPIA);
		cy.get(`${PANEL} [data-testid="tag-badges"] > span`)
			.first()
			.should("have.css", "color", DEVOTIONAL);

		openSettings();
		radio("bc-paper", "dark").should("be.checked");
		choose("Cor da página", "Sépia");
		cy.get("html").should("not.have.class", "dark");
		cy.get("main").should("have.css", "background-color", SEPIA);
		radio("bc-paper", "sepia").should("be.checked");

		choose("Cor da página", "Escuro");
		cy.get("html").should("have.class", "dark");
		radio("bc-paper", "dark").should("be.checked");
		stored("bc:reading").should("eq", '{"paper":"sepia"}');
	});

	it("does not touch the theme of a reader who follows the system in light mode", () => {
		visit();
		cy.get("html").should("not.have.class", "dark");
		openSettings();
		choose("Cor da página", "Creme");
		cy.get("html").should("have.attr", "data-bc-paper", "cream");
		stored("theme").should("eq", null);
	});

	it("keeps the keys to itself: arrows stay on the chapter, Escape closes only the window", () => {
		visit();
		openSettings();
		cy.focused().should("have.attr", "aria-label", "Fechar");
		cy.focused().trigger("keydown", { key: "ArrowRight" });
		// Long enough for a navigation to have started.
		cy.wait(800);
		cy.location("pathname").should("eq", "/verses/gn/1");
		cy.focused().trigger("keydown", { key: "Escape" });
		cy.get(DIALOG).should("not.exist");
		cy.focused().should("have.attr", "data-testid", "reading-settings-button");

		openVerse(1);
		openSettings();
		radio("bc-align", "justify").focus().check({ force: true });
		cy.focused().should("have.value", "justify");
		cy.contains(`${DIALOG} button`, "Restaurar padrão")
			.focus()
			.trigger("keydown", { key: "Escape" });
		cy.get(DIALOG).should("not.exist");
		cy.get(PANEL).should("be.visible");
	});

	[
		[390, 664],
		[667, 375],
		[1280, 600],
	].forEach(([width, height]) => {
		it(`fits a ${width}x${height} screen at 140%`, () => {
			cy.viewport(width, height);
			visit("/verses/gn/1", { "bc-text-scale": "1.4" });
			openSettings();
			cy.window().then((win) => {
				cy.get(DIALOG).should(($dialog) => {
					const box = $dialog[0].getBoundingClientRect();
					expect(box.top).to.be.at.least(0);
					expect(box.left).to.be.at.least(0);
					expect(box.bottom).to.be.at.most(win.innerHeight);
					expect(box.right).to.be.at.most(win.innerWidth);
				});
			});
			cy.contains(`${DIALOG} button`, "Restaurar padrão")
				.scrollIntoView()
				.should("be.visible")
				.click();
			expectZoom("1");
		});
	});

	it("restores the default look and leaves the theme alone", () => {
		visit("/verses/gn/1", {
			theme: "dark",
			"bc-text-scale": "1.2",
			"bc:reading":
				'{"font":"sans","width":"wide","paper":"blue","align":"justify","caps":true}',
		});
		openSettings();
		radio("bc-caps", "caps").should("be.checked");
		cy.contains(`${DIALOG} button`, "Restaurar padrão").click();

		cy.get(DIALOG)
			.should("be.visible")
			.find("output")
			.should("have.text", "100%");
		expectNoAttributes();
		expectZoom("1");
		stored("bc:reading").should("eq", null);
		stored("bc-text-scale").should("eq", null);
		cy.get("html").should("have.class", "dark");
		stored("theme").should("eq", "dark");
		radio("bc-font", "default").should("be.checked");
		radio("bc-width", "medium").should("be.checked");
		radio("bc-align", "left").should("be.checked");
		radio("bc-caps", "normal").should("be.checked");
		cy.get(SLIDER).should("have.value", "2");
	});

	it("keeps the size saved before and steps through the stops", () => {
		visit("/verses/gn/1", { "bc-text-scale": "0.95" });
		expectZoom("0.95");
		openSettings();
		cy.get(`${DIALOG} output`).should("have.text", "95%");

		const bigger = '[aria-label="Aumentar tamanho do texto"]';
		cy.get(bigger).click();
		expectZoom("1");
		["110%", "120%", "130%", "140%"].forEach((shown) => {
			cy.get(bigger).click();
			cy.get(`${DIALOG} output`).should("have.text", shown);
		});
		cy.get(bigger).should("have.attr", "aria-disabled", "true").click();
		cy.get(`${DIALOG} output`).should("have.text", "140%");
		cy.focused().should("have.attr", "aria-label", "Aumentar tamanho do texto");
		stored("bc-text-scale").should("eq", "1.4");
	});

	it("applies the choice until the page is reloaded when the browser refuses to store it", () => {
		cy.visit("/verses/gn/1", {
			onBeforeLoad(win) {
				const original = win.Storage.prototype.setItem;
				cy.stub(win.Storage.prototype, "setItem").callsFake(function (
					this: Storage,
					key: string,
					value: string,
				) {
					if (key === "bc:reading" || key === "bc-text-scale") {
						throw new win.Error("QuotaExceededError");
					}
					original.call(this, key, value);
				});
			},
		});
		openSettings();
		choose("Cor da página", "Creme");
		cy.get('[aria-label="Aumentar tamanho do texto"]').click();
		closeSettings();
		cy.get("html").should("have.attr", "data-bc-paper", "cream");

		// Another chapter of the same visit.
		cy.contains("main a", "Capítulo 2").click();
		cy.location("pathname").should("eq", "/verses/gn/2");
		cy.get("html").should("have.attr", "data-bc-paper", "cream");
		expectZoom("1.1");
		openSettings();
		radio("bc-paper", "cream").should("be.checked");
		cy.get(`${DIALOG} output`).should("have.text", "110%");
	});

	it("follows what was saved last, from another tab too", () => {
		visit();
		openSettings();
		choose("Cor da página", "Sépia");
		closeSettings();
		// What a second tab does.
		cy.window().then((win) => {
			win.localStorage.setItem("bc:reading", '{"paper":"blue"}');
		});

		cy.contains("main a", "Capítulo 2").click();
		cy.location("pathname").should("eq", "/verses/gn/2");
		cy.get("html").should("have.attr", "data-bc-paper", "blue");
	});

	it("moves the size with the slider, step by step and with the arrow keys", () => {
		visit("/verses/gn/1", { "bc-text-scale": "0.95" });
		openSettings();
		cy.get(`${DIALOG} output`).should("have.text", "95%");
		cy.get(SLIDER)
			.should("have.attr", "aria-valuetext", "95%")
			.and("have.attr", "min", "0")
			.and("have.attr", "max", "6")
			.and("have.attr", "step", "1")
			.focus();

		// From a size saved between two steps, an arrow goes to the next step.
		pressKey("ArrowRight");
		expectZoom("1");
		pressKey("ArrowRight");
		expectZoom("1.1");
		cy.get(SLIDER)
			.should("have.value", "3")
			.and("have.attr", "aria-valuetext", "110%");
		cy.get(`${DIALOG} output`).should("have.text", "110%");
		pressKey("ArrowLeft");
		expectZoom("1");
		pressKey("ArrowLeft");
		expectZoom("0.9");
		stored("bc-text-scale").should("eq", "0.9");
		// The keys stayed in the window.
		cy.location("pathname").should("eq", "/verses/gn/1");
	});

	[
		[1280, 800, "1"],
		[1280, 800, "1.2"],
		[375, 667, "1"],
	].forEach(([width, height, scale]) => {
		it(`keeps still under the finger while the size is dragged (${width}px, from ${scale})`, () => {
			cy.viewport(Number(width), Number(height));
			visit("/verses/gn/1", { "bc-text-scale": String(scale) });
			openSettings();
			cy.get(SLIDER).then(($slider) => {
				const slider = $slider[0];
				const dialog = slider.closest(DIALOG) as Element;
				const before = [edges(dialog), edges(slider)];
				const track = slider.getBoundingClientRect();
				const middle = track.top + track.height / 2;
				const unmoved = () =>
					expect([edges(dialog), edges(slider)]).to.deep.equal(before);

				// Press near the left end, drag to the right end and back.
				cy.then(() => mouse("mousePressed", track.left + 2, middle));
				expectZoom("0.85");
				cy.then(unmoved);
				cy.then(() => mouse("mouseMoved", track.right - 2, middle));
				expectZoom("1.4");
				cy.get(`${DIALOG} output`).should("have.text", "140%");
				cy.then(unmoved);
				cy.then(() =>
					mouse("mouseMoved", track.left + track.width / 2, middle),
				);
				expectZoom("1.1");
				cy.then(unmoved);
				cy.then(() =>
					mouse("mouseReleased", track.left + track.width / 2, middle),
				);
				stored("bc-text-scale").should("eq", "1.1");
			});
		});
	});

	[
		[1280, 800],
		[390, 844],
	].forEach(([width, height]) => {
		it(`shows the window at the reader's own size (${width}px)`, () => {
			cy.viewport(width, height);
			visit("/verses/gn/1", { "bc-text-scale": "1.4" });
			openSettings();
			// What a CSS pixel of the window measures on the screen.
			cy.get(BIGGER).should(($button) => {
				const ratio =
					$button[0].getBoundingClientRect().width / $button[0].offsetWidth;
				expect(ratio).to.be.closeTo(Math.min(1.4, width / 360), 0.03);
			});
		});
	});

	[
		[1280, 800, "1"],
		[1280, 800, "1.4"],
		[375, 667, "1"],
		[375, 667, "1.4"],
		[320, 568, "1"],
		[320, 568, "1.4"],
		[360, 640, "1"],
		[414, 896, "1"],
		[640, 960, "1"],
		[640, 960, "1.4"],
	].forEach(([width, height, scale]) => {
		it(`lays every group out as one row of equal tiles (${width}px, size ${scale})`, () => {
			cy.viewport(Number(width), Number(height));
			visit("/verses/gn/1", { "bc-text-scale": String(scale) });
			openSettings();
			cy.get(DIALOG).should(($dialog) => {
				const groups = [...$dialog[0].querySelectorAll("fieldset")].filter(
					(group) => group.offsetParent !== null,
				);
				// Width is not offered on a phone.
				expect(groups).to.have.length(Number(width) >= 768 ? 5 : 4);
				const outer = groups[0].getBoundingClientRect();
				groups.forEach((group) => {
					const name = group.querySelector("legend")?.textContent;
					const tiles = [
						...group.querySelectorAll("label > span"),
					] as HTMLElement[];
					const boxes = tiles.map((tile) => tile.getBoundingClientRect());
					const row = group.getBoundingClientRect();
					expect(row.left, `${name} left`).to.be.closeTo(outer.left, 1);
					expect(row.right, `${name} right`).to.be.closeTo(outer.right, 1);
					expect(boxes[0].left, `${name} first`).to.be.closeTo(row.left, 1);
					expect(boxes[boxes.length - 1].right, `${name} last`).to.be.closeTo(
						row.right,
						1,
					);
					boxes.forEach((box) => {
						expect(box.top, `${name} one row`).to.be.closeTo(boxes[0].top, 1);
						expect(box.width, `${name} width`).to.be.closeTo(boxes[0].width, 1);
						expect(box.height, `${name} height`).to.be.closeTo(
							boxes[0].height,
							1,
						);
					});
					tiles.forEach((tile) => {
						expect(
							tile.scrollWidth,
							`${name} ${tile.textContent}`,
						).to.be.at.most(tile.clientWidth);
					});
				});
				// A name broken in two lines would make its row taller than the rest.
				const heights = groups.map(
					(group) =>
						(
							group.querySelector("label > span") as Element
						).getBoundingClientRect().height,
				);
				heights.forEach((tall) => {
					expect(tall, "tile height in every group").to.be.closeTo(
						heights[0],
						1,
					);
				});
				const body = groups[0].closest(".overflow-y-auto") as HTMLElement;
				expect(body.scrollWidth).to.be.at.most(body.clientWidth);
			});
			// The letters of the size row line up with the edges of the tiles.
			cy.get(DIALOG).should(($dialog) => {
				const doc = $dialog[0].ownerDocument;
				const letter = (selector: string) => {
					const range = doc.createRange();
					range.selectNodeContents(doc.querySelector(selector) as Element);
					return range.getBoundingClientRect();
				};
				const row = (
					$dialog[0].querySelector("fieldset") as Element
				).getBoundingClientRect();
				expect(letter(SMALLER).left, "small A").to.be.closeTo(row.left, 2);
				expect(letter(BIGGER).right, "big A").to.be.closeTo(row.right, 2);
			});
			// The size row stays whole: small A, slider, big A.
			cy.get(SLIDER).should(($slider) => {
				const doc = $slider[0].ownerDocument;
				const [small, slider, big] = [
					doc.querySelector(SMALLER) as Element,
					$slider[0],
					doc.querySelector(BIGGER) as Element,
				].map((element) => element.getBoundingClientRect());
				expect(small.right).to.be.at.most(slider.left);
				expect(slider.right).to.be.at.most(big.left);
				expect(Math.abs(big.top - small.top)).to.be.lessThan(1);
				expect(slider.width).to.be.at.least(120);
			});
		});
	});

	[
		[1280, 800],
		[1280, 720],
		[375, 667],
		[360, 640],
	].forEach(([width, height]) => {
		it(`shows everything at once on a ${width}x${height} screen`, () => {
			cy.viewport(width, height);
			visit();
			openSettings();
			cy.get(`${DIALOG} .overflow-y-auto`).should(($body) => {
				expect($body[0].scrollHeight).to.be.at.most($body[0].clientHeight);
			});
		});
	});

	it("draws an example of every option", () => {
		cy.viewport(1280, 800);
		visit();
		openSettings();
		cy.get(`${DIALOG} input[type="checkbox"]`).should("not.exist");
		cy.get(`${DIALOG} fieldset label`)
			.should("have.length", 15)
			.each(($label) => {
				expect($label.find('input[type="radio"]')).to.have.length(1);
				expect($label.find('span > [aria-hidden="true"]')).to.have.length(1);
			});

		const art = (name: string, value: string) =>
			radio(name, value).next().find('[aria-hidden="true"]');
		[
			["default", "Merriweather"],
			["serif", "Lora"],
			["sans", "Inter"],
		].forEach(([value, family]) => {
			art("bc-font", value)
				.children()
				.should("have.text", "Aa")
				.and("have.css", "font-family")
				.and("include", family);
		});
		art("bc-paper", "sepia")
			.children()
			.should("have.text", "Aa")
			.and("have.css", "background-color", SEPIA);
		art("bc-caps", "normal").should("have.text", "Aa");
		art("bc-caps", "caps").should("have.text", "AA");

		// The lines of the drawings tell the options apart.
		const lines = (name: string, value: string) =>
			art(name, value)
				.find("line")
				.then(($lines) =>
					[...$lines].map(
						(line) =>
							Number(line.getAttribute("x2")) - Number(line.getAttribute("x1")),
					),
				);
		lines("bc-align", "justify").then((widths) => {
			expect(new Set(widths).size).to.eq(1);
		});
		lines("bc-align", "left").then((widths) => {
			expect(new Set(widths).size).to.be.greaterThan(2);
		});
		lines("bc-width", "narrow").then(([narrow]) => {
			lines("bc-width", "medium").then(([medium]) => {
				lines("bc-width", "wide").then(([wide]) => {
					expect(narrow).to.be.lessThan(medium);
					expect(medium).to.be.lessThan(wide);
				});
			});
		});
	});

	it("widens the column and the panel, or narrows the column alone", () => {
		cy.viewport(1366, 800);
		visit();
		openSettings();
		choose("Largura do texto", "Larga");
		closeSettings();
		cy.get(COLUMN).should("have.css", "max-width", "860px");
		// The side arrow stays just outside the column.
		cy.get('[data-testid="chapter-arrow-next"]').should(($arrow) => {
			const column = $arrow[0].ownerDocument.querySelector(COLUMN);
			const gap =
				$arrow[0].getBoundingClientRect().left -
				Number(column?.getBoundingClientRect().right);
			expect(gap).to.be.closeTo(20, 2);
		});
		openVerse(1);
		cy.get(PANEL).should("have.css", "width", "520px");
		cy.get("main").should("have.css", "padding-right", "520px");
		cy.get(".bc-desktop-help-fab").should("have.css", "right", "540px");

		openSettings();
		choose("Largura do texto", "Estreita");
		closeSettings();
		cy.get(COLUMN).should("have.css", "max-width", "560px");
		cy.get(PANEL).should("have.css", "width", "420px");
	});

	it("keeps the big chapter number on screen beside the panel when wide", () => {
		cy.viewport(1280, 800);
		cy.seedDb({
			books: [
				{ ...bookFixture.book, abbrev: "sl", name: "Salmos", chapters: 150 },
			],
			verses: [
				{
					abbrev: "sl",
					chapter: 100,
					verseNumber: 1,
					text: "Linha inventada para um capítulo de três algarismos.",
					reference: "Sl 100:1",
				},
			],
		});
		// 100 is the widest of the 150 chapter numbers.
		visit("/verses/sl/100", { "bc:reading": '{"width":"wide"}' });
		openVerse(1);
		// The padding slides in: measure only once the panel has its room.
		cy.get("main").should("have.css", "padding-right", "480px");
		cy.contains("main div", /^100$/).should(($number) => {
			const main = $number[0].closest("main") as HTMLElement;
			expect($number[0].getBoundingClientRect().left).to.be.at.least(
				main.getBoundingClientRect().left,
			);
		});
		// The column is no narrower than the default one.
		cy.get(COLUMN).invoke("outerWidth").should("be.at.least", 680);
	});

	[
		[1024, "1"],
		[1100, "1"],
		[1280, "1"],
		[1280, "1.2"],
	].forEach(([width, scale]) => {
		it(`never narrows the verses by choosing Larga (${width}px, size ${scale}, comments open)`, () => {
			cy.viewport(Number(width), 800);
			visit("/verses/gn/1", { "bc-text-scale": String(scale) });
			openVerse(1);
			// The padding slides in: measure only once the panel has its room.
			const column = () => {
				cy.window().then((win) => {
					cy.get(PANEL).then(($panel) => {
						// Computed, as the padding is: jQuery's width would count the zoom.
						const { width: panel } = win.getComputedStyle($panel[0]);
						cy.get("main").should(($main) => {
							const { paddingRight } = win.getComputedStyle($main[0]);
							expect(parseFloat(paddingRight)).to.be.closeTo(
								parseFloat(panel),
								0.01,
							);
						});
					});
				});
				return cy.get(COLUMN).invoke("outerWidth");
			};
			column().then((medium) => {
				openSettings();
				choose("Largura do texto", "Larga");
				closeSettings();
				column().then((wide) => {
					// Zoomed layout rounds: allow a pixel.
					expect(Number(wide)).to.be.at.least(Number(medium) - 1);
				});
			});
		});
	});

	it("keeps the side arrows off the verses when wide and the text is large", () => {
		cy.viewport(1024, 768);
		visit("/verses/gn/1", {
			"bc:reading": '{"width":"wide"}',
			"bc-text-scale": "1.2",
		});
		cy.get('[data-testid="chapter-arrow-next"]').should(($arrow) => {
			const row = $arrow[0].ownerDocument.querySelector(
				'li[id="1"]',
			) as HTMLElement;
			expect($arrow[0].getBoundingClientRect().left).to.be.at.least(
				row.getBoundingClientRect().right,
			);
		});
	});

	it("has no width to choose on a phone, and ignores the one saved", () => {
		cy.viewport(390, 844);
		visit("/verses/gn/1", { "bc:reading": '{"width":"wide"}' });
		cy.get(COLUMN).should("have.css", "max-width", "680px");
		openSettings();
		cy.contains(`${DIALOG} legend`, "Largura do texto").should(
			"not.be.visible",
		);
		cy.contains(`${DIALOG} legend`, "Alinhamento").should("be.visible");
	});

	it("applies the saved colour to the offline reader", () => {
		visit("/leitura-offline", { "bc:reading": '{"paper":"sepia"}' });
		cy.get("main").should("have.css", "background-color", SEPIA);
		cy.get(COLUMN).should("have.css", "max-width", "680px");
	});

	it("moves the size when a finger drags the slider", () => {
		cy.viewport(375, 667);
		visit();
		openSettings();
		cy.get(SLIDER).then(($slider) => {
			const track = $slider[0].getBoundingClientRect();
			const middle = track.top + track.height / 2;
			// A finger drifts as it goes.
			swipe([track.left + 2, middle], [track.right - 2, middle + 20]);
		});
		cy.get(`${DIALOG} output`).should("have.text", "140%");
		expectZoom("1.4");
		stored("bc-text-scale").should("eq", "1.4");
	});

	it("leaves the size alone when a finger scrolls the window from the slider", () => {
		cy.viewport(667, 375);
		visit();
		openSettings();
		cy.get(SLIDER).then(($slider) => {
			const track = $slider[0].getBoundingClientRect();
			const nearEnd = track.left + track.width * 0.9;
			const middle = track.top + track.height / 2;
			swipe([nearEnd, middle], [nearEnd - 4, middle - 120]);
		});
		// The window scrolled...
		cy.get(`${DIALOG} .overflow-y-auto`).should(($body) => {
			expect($body[0].scrollTop).to.be.greaterThan(0);
		});
		// ...and nothing else changed.
		cy.get(`${DIALOG} output`).should("have.text", "100%");
		cy.get(SLIDER).should("have.value", "2");
		expectZoom("1");
		stored("bc-text-scale").should("not.eq", "1.4");
	});

	it("brings the whole option into view when the keyboard reaches it", () => {
		cy.viewport(667, 375);
		visit();
		openSettings();
		cy.get(SLIDER).focus();
		// The big "A", then one stop in each group.
		pressKey("Tab");
		["bc-font", "bc-paper", "bc-align", "bc-caps"].forEach((name) => {
			pressKey("Tab");
			cy.focused()
				.should("have.attr", "name", name)
				.should(($radio) => {
					const tile = $radio.next()[0].getBoundingClientRect();
					const body = $radio.closest(".overflow-y-auto")[0];
					const room = body.getBoundingClientRect();
					// The focus ring reaches 4px beyond the tile.
					expect(tile.top - 4, `${name} top`).to.be.at.least(room.top - 0.5);
					expect(tile.bottom + 4, `${name} bottom`).to.be.at.most(
						room.bottom + 0.5,
					);
				});
		});
	});

	it("gives each option's control the whole of its tile", () => {
		// Where a finger exploring the screen with a screen reader finds it.
		visit();
		openSettings();
		cy.get(`${DIALOG} fieldset input[type="radio"]`).each(($radio) => {
			if ($radio[0].offsetParent === null) return;
			expect(edges($radio[0]), String($radio.val())).to.deep.equal(
				edges($radio.next()[0]),
			);
		});
	});

	// Media queries do not see the reader's text size: at 130% a 320px phone has
	// room for only 246px of header, and "Aa" ran into the search icon.
	["1", "1.3", "1.4"].forEach((size) => {
		it(`keeps the search icon and Aa apart in a 320px header (size ${size})`, () => {
			cy.viewport(320, 568);
			visit("/verses/gn/1", { "bc-text-scale": size });
			cy.get(BUTTON).should(($button) => {
				const doc = $button[0].ownerDocument;
				const box = (selector: string) =>
					(doc.querySelector(selector) as Element).getBoundingClientRect();
				const icon = box('[data-testid="header-search-button"] svg');
				expect(icon.right, "icon ends before Aa").to.be.lessThan(
					box(`${BUTTON} span`).left,
				);
				const tapped = doc.elementFromPoint(
					icon.left + icon.width / 2,
					icon.top + icon.height / 2,
				);
				expect(
					tapped?.closest("button")?.getAttribute("aria-label"),
					"what a tap on the icon reaches",
				).to.eq("Buscar");
				if (size === "1") {
					// With room to spare the header is spaced as before.
					expect(
						box('[data-tour="omnisearch"]').left -
							box('header a[aria-label$="início"]').right,
					).to.be.closeTo(12, 0.5);
				}
			});
		});
	});

	it("keeps its close button clear of the offline banner", () => {
		cy.viewport(375, 667);
		visit("/verses/gn/1", { "bc-text-scale": "1.4" });
		cy.get(VERSE).should("be.visible");
		cy.window().then((win) => {
			Object.defineProperty(win.navigator, "onLine", {
				configurable: true,
				get: () => false,
			});
			win.dispatchEvent(new win.Event("offline"));
		});
		cy.get('[data-testid="offline-banner"]').should("be.visible");
		openSettings();
		cy.get(`${DIALOG} [aria-label="Fechar"]`).should(($close) => {
			const box = $close[0].getBoundingClientRect();
			const top = $close[0].ownerDocument.elementFromPoint(
				box.left + box.width / 2,
				box.top + box.height / 2,
			);
			expect($close[0].contains(top), "the X is on top").to.eq(true);
		});
		closeSettings();
	});
});

describe("Reading settings in high contrast", () => {
	const emulate = (value: "active" | "none") =>
		Cypress.automation("remote:debugger:protocol", {
			command: "Emulation.setEmulatedMedia",
			params: {
				features: [
					{ name: "forced-colors", value },
					{ name: "prefers-color-scheme", value: "light" },
				],
			},
		});
	// How dark a fill looks on the white window.
	const luminance = (fill: string) => {
		const [r, g, b, alpha = 1] = (fill.match(/[\d.]+/g) ?? []).map(Number);
		const [lr, lg, lb] = [r, g, b].map((channel) => {
			const srgb = (channel * alpha + 255 * (1 - alpha)) / 255;
			return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
	};

	beforeEach(() => {
		cy.wrap(null).then(() => emulate("active"));
	});
	afterEach(() => {
		cy.wrap(null).then(() => emulate("none"));
	});

	it("keeps the slider and the colour samples", () => {
		visit();
		openSettings();
		cy.get(SLIDER).should("have.css", "appearance", "auto");
		radio("bc-paper", "sepia")
			.next()
			.find('[aria-hidden="true"] > *')
			.should("have.css", "background-color", SEPIA);
	});

	it("still shows which option is chosen", () => {
		visit();
		openSettings();
		radio("bc-align", "left")
			.next()
			.then(($chosen) => {
				radio("bc-align", "justify")
					.next()
					.should(($other) => {
						const [dark, light] = [$chosen, $other]
							.map(($pill) => luminance($pill.css("background-color")))
							.sort((a, b) => a - b);
						expect((light + 0.05) / (dark + 0.05)).to.be.at.least(3);
					});
			});
	});

	it("rings the focused option in the system's own colour", () => {
		visit();
		openSettings();
		// An arrow chooses the next option and leaves the keyboard's ring on it.
		radio("bc-align", "left").focus();
		pressKey("ArrowRight");
		// The names of the other tiles are drawn in the system's text colour.
		radio("bc-align", "left")
			.next()
			.invoke("css", "color")
			.then((text) => {
				cy.focused()
					.should("have.value", "justify")
					.next()
					.should("have.css", "outline-style", "solid")
					.and("have.css", "outline-color", String(text));
			});
	});
});

describe("Reading settings in the tour and the help page", () => {
	it("is introduced by the chapter tour", () => {
		cy.viewport(1280, 800);
		cy.loginAs(users.alice.email, users.alice.password);
		visit("/verses/gn/1?tour=1");
		["Boas-vindas", "Navegar pelos livros", "Busca global"].forEach((title) => {
			cy.contains(".driver-popover-title", title, { timeout: 15000 });
			cy.get(".driver-popover-next-btn").click();
		});
		cy.contains(".driver-popover-title", "Ferramentas do leitor");
		cy.contains(".driver-popover-description", "Toque em Aa");
		cy.get(BUTTON).parent().should("have.class", "driver-active-element");

		// A window opened now would sit under the tour's shade, out of reach.
		cy.get(BUTTON).click();
		cy.get(`${DIALOG}[aria-modal="true"]`).should("not.exist");
		cy.contains(".driver-popover-title", "Ferramentas do leitor");
		cy.get(".driver-popover-close-btn").click();
		openSettings();
	});

	[
		[1280, 800, ["Boas-vindas", "Navegar pelos livros", "Busca global"]],
		[375, 667, ["Boas-vindas", "Busca global"]],
	].forEach(([width, height, before]) => {
		it(`keeps the tour's step on screen at the largest text (${width}px)`, () => {
			cy.viewport(Number(width), Number(height));
			cy.loginAs(users.alice.email, users.alice.password);
			visit("/verses/gn/1?tour=1", { "bc-text-scale": "1.4" });
			(before as string[]).forEach((title) => {
				cy.contains(".driver-popover-title", title, { timeout: 15000 });
				cy.get(".driver-popover-next-btn").click({ force: true });
			});
			cy.contains(".driver-popover-title", "Ferramentas do leitor");
			cy.window().then((win) => {
				cy.get(".driver-popover").should(($popover) => {
					const box = $popover[0].getBoundingClientRect();
					const button = (
						$popover[0].ownerDocument.querySelector(BUTTON) as Element
					).getBoundingClientRect();
					expect(box.left, "left").to.be.at.least(0);
					expect(box.right, "right").to.be.at.most(win.innerWidth);
					expect(box.top, "below the button").to.be.at.least(button.bottom);
					expect(box.bottom, "bottom").to.be.at.most(win.innerHeight);
				});
			});
		});
	});

	it("is described on the help page", () => {
		cy.visit("/help");
		cy.contains("h4", "Ajustes de Leitura (Aa)").should("exist");
		cy.contains("As escolhas ficam salvas só neste aparelho.").should("exist");
	});
});
