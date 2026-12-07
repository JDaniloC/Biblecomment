/// <reference types="cypress" />
/**
 * The strip that suggests installing, in Android browsers only (#264).
 * Cypress's own user agent is not Android, so other specs never see it.
 */
import users from "../fixtures/users.json";
import bookFixture from "../fixtures/book-gn.json";

const ANDROID_UA =
	"Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";
const IPHONE_UA =
	"Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

const DISMISSED_KEY = "bc:install-banner-dismissed-at";
const INSTALLED_KEY = "bc:install-banner-installed";
const DAY = 24 * 60 * 60 * 1000;

const STRIP = '[data-testid="install-banner"]';
const CLOSE = '[aria-label="Dispensar sugestão de instalação"]';
const TABBAR = '[data-testid="mobile-tabbar"]';

type Setup = (win: Cypress.AUTWindow) => void;

function visit(
	path: string,
	{
		userAgent = ANDROID_UA,
		before,
	}: { userAgent?: string | null; before?: Setup } = {},
) {
	cy.visit(path, {
		onBeforeLoad(win) {
			if (userAgent) {
				Object.defineProperty(win.navigator, "userAgent", {
					value: userAgent,
					configurable: true,
				});
			}
			before?.(win);
		},
	});
	cy.wait("@session");
}

// The strip waits for the session and one effect, so give React that moment
// before saying it is not there.
function expectNoStrip(landmark: string) {
	cy.get(landmark).should("be.visible");
	cy.wait(300);
	cy.get(STRIP).should("not.exist");
}

const asStandalone: Setup = (win) => {
	const original = win.matchMedia.bind(win);
	win.matchMedia = (query: string) =>
		query.includes("standalone")
			? ({
					matches: true,
					media: query,
					addEventListener() {
						// This stand-in never changes, so there is nothing to tell.
					},
					removeEventListener() {
						// Nothing was added.
					},
				} as unknown as MediaQueryList)
			: original(query);
};

const openedBy =
	(referrer: string): Setup =>
	(win) => {
		Object.defineProperty(win.document, "referrer", {
			value: referrer,
			configurable: true,
		});
	};

/** What Chrome fires when it is willing to install the site. */
function offerInstall(outcome: "accepted" | "dismissed") {
	const prompt = cy.stub().as("prompt");
	prompt.resolves();
	cy.window().then((win) => {
		const event = new win.Event("beforeinstallprompt", { cancelable: true });
		Object.assign(event, {
			prompt,
			userChoice: Promise.resolve({ outcome }),
		});
		win.dispatchEvent(event);
		// Chrome's own mini-bar would sit on the tab bar.
		expect(event.defaultPrevented, "defaultPrevented").to.eq(true);
	});
}

const stored = (key: string) =>
	cy.window().then((win) => win.localStorage.getItem(key));

describe("Install suggestion on Android", () => {
	beforeEach(() => {
		cy.resetDb();
		cy.seedDb({
			users: [users.alice],
			books: [bookFixture.book],
			verses: bookFixture.verses,
		});
		cy.viewport(360, 740);
		cy.intercept("GET", "/api/auth/session").as("session");
	});

	it("sits above the header and explains how to install from the menu", () => {
		visit("/");
		cy.get(STRIP)
			.should("be.visible")
			.and("contain.text", "Instale o Bible Comment no celular.");
		cy.get(STRIP).then(($strip) => {
			const strip = $strip[0].getBoundingClientRect();
			cy.get("header").should(($header) => {
				expect($header[0].getBoundingClientRect().top).to.be.gte(
					strip.bottom - 1,
				);
			});
		});
		// One row on a regular phone: the close button stays level with the text.
		cy.get(`${STRIP} p`)
			.first()
			.then(($text) => {
				const text = $text[0].getBoundingClientRect();
				cy.get(CLOSE).should(($close) => {
					const close = $close[0].getBoundingClientRect();
					expect(close.top + close.height / 2).to.be.closeTo(
						text.top + text.height / 2,
						2,
					);
				});
			});

		cy.contains("Adicionar à tela inicial").should("not.be.visible");
		cy.contains("button", "Como instalar")
			.should("have.attr", "aria-expanded", "false")
			.click()
			.should("have.attr", "aria-expanded", "true");
		cy.contains("Adicionar à tela inicial").should("be.visible");
		cy.get(TABBAR).should("be.visible");
		// Reading the instructions is not a dismissal.
		stored(DISMISSED_KEY).should("eq", null);
	});

	it("keeps its buttons on a narrow phone with the largest text", () => {
		cy.viewport(320, 640);
		visit("/privacy", {
			before: (win) => win.localStorage.setItem("bc-text-scale", "1.4"),
		});
		cy.window().should((win) => {
			expect(win.getComputedStyle(win.document.body).zoom).to.eq("1.4");
		});

		cy.contains("button", "Como instalar").click();
		cy.get(STRIP).should(($strip) => {
			expect($strip[0].scrollWidth, "nothing off to the side").to.be.lte(
				$strip[0].clientWidth,
			);
		});
	});

	it("is absent on a computer, which keeps Chrome's own offer", () => {
		visit("/privacy", { userAgent: null });
		expectNoStrip("h1");
		cy.window().then((win) => {
			const event = new win.Event("beforeinstallprompt", { cancelable: true });
			win.dispatchEvent(event);
			expect(event.defaultPrevented).to.eq(false);
		});
	});

	it("is absent on an iPhone", () => {
		visit("/privacy", { userAgent: IPHONE_UA });
		expectNoStrip("h1");
	});

	it("is absent in the installed site, and the browser tab then stops asking", () => {
		visit("/privacy", { before: asStandalone });
		expectNoStrip("h1");

		// A browser tab does not share the app window's sessionStorage: only
		// what went to localStorage can keep it quiet.
		cy.window().then((win) => win.sessionStorage.clear());
		visit("/privacy");
		expectNoStrip("h1");
	});

	it("is absent when our own app opens the page, also after a reload", () => {
		visit("/privacy", {
			before: openedBy("android-app://br.com.biblecomment.app/"),
		});
		expectNoStrip("h1");

		// A reload loses the referrer; the tab's own memory has to hold.
		cy.window().then((win) => win.localStorage.removeItem(INSTALLED_KEY));
		visit("/privacy");
		expectNoStrip("h1");
	});

	it("still shows when another app opens the page", () => {
		visit("/privacy", { before: openedBy("android-app://com.example.mail/") });
		cy.get(STRIP).should("be.visible");
	});

	it("stays dismissed for 30 days", () => {
		visit("/privacy");
		cy.get(CLOSE).click();
		cy.get(STRIP).should("not.exist");
		stored(DISMISSED_KEY).should("be.a", "string");

		visit("/privacy");
		expectNoStrip("h1");
		// Chrome's offer is still held back while snoozed.
		offerInstall("accepted");
		cy.get(STRIP).should("not.exist");

		cy.window().then((win) =>
			win.localStorage.setItem(DISMISSED_KEY, String(Date.now() - 31 * DAY)),
		);
		visit("/privacy");
		cy.get(STRIP).should("be.visible");
	});

	it("installs with the browser's dialog when Chrome offers one", () => {
		visit("/");
		cy.get(STRIP).should("be.visible");
		offerInstall("accepted");

		cy.contains(`${STRIP} button`, /^Instalar$/).click();
		cy.get("@prompt").should("have.been.calledOnce");
		cy.get(STRIP).should("not.exist");
		stored(INSTALLED_KEY).should("eq", "1");
	});

	it("snoozes when the browser's dialog is cancelled", () => {
		visit("/");
		cy.get(STRIP).should("be.visible");
		offerInstall("dismissed");

		cy.contains(`${STRIP} button`, /^Instalar$/).click();
		cy.get(STRIP).should("not.exist");
		stored(DISMISSED_KEY).should("be.a", "string");
		stored(INSTALLED_KEY).should("eq", null);
	});

	it("goes away once the site is installed from the browser menu", () => {
		visit("/");
		cy.get(STRIP).should("be.visible");
		cy.window().then((win) => win.dispatchEvent(new win.Event("appinstalled")));

		cy.get(STRIP).should("not.exist");
		stored(INSTALLED_KEY).should("eq", "1");
	});

	it("comes back when Chrome offers again, which means it was uninstalled", () => {
		visit("/privacy", {
			before: (win) => win.localStorage.setItem(INSTALLED_KEY, "1"),
		});
		expectNoStrip("h1");
		offerInstall("accepted");

		cy.get(STRIP).should("be.visible");
		stored(INSTALLED_KEY).should("eq", null);
	});

	it("is absent on the sign-in screen", () => {
		visit("/login");
		expectNoStrip("form");
	});

	it("never joins the e-mail verification warning, closed or not", () => {
		cy.resetDb();
		cy.seedDb({ users: [{ ...users.alice, emailVerified: false }] });
		cy.loginAs(users.alice.email, users.alice.password);
		visit("/home");

		cy.get('[data-testid="email-verification-banner"]').should("be.visible");
		cy.get(STRIP).should("not.exist");
		cy.get('[data-testid="email-verification-banner"] button').click();
		cy.get('[data-testid="email-verification-banner"]').should("not.exist");
		cy.get(STRIP).should("not.exist");
	});

	it("gives way to the comment panel and, on a tablet, to the books panel", () => {
		visit(`/verses/${bookFixture.book.abbrev}/1`);
		cy.get(STRIP).should("be.visible");

		cy.get("#1").click();
		cy.get('[data-testid="comments-sidebar"]').should("be.visible");
		cy.get(STRIP).should("not.be.visible");
		cy.findByLabelText("Fechar comentários").click();
		cy.get(STRIP).should("be.visible");

		cy.viewport(800, 1000);
		cy.get('[data-testid="header-books-button"]')
			.should("contain.text", "Gênesis 1")
			.click();
		cy.get('[data-testid="book-navigator"]').should("be.visible");
		cy.get(STRIP).should("not.be.visible");
		cy.findByLabelText("Fechar livros").click();
		cy.get(STRIP).should("be.visible");
	});

	it("gives way to a tutorial", () => {
		cy.loginAs(users.alice.email, users.alice.password);
		visit("/home?tour=1");

		cy.get(".driver-popover").should("be.visible");
		cy.get(STRIP).should("not.be.visible");
		cy.get(".driver-popover-close-btn").click();
		cy.get(STRIP).should("be.visible");
	});

	it("gives way to the offline warning", () => {
		const goOnline = (online: boolean) =>
			cy.window().then((win) => {
				Object.defineProperty(win.navigator, "onLine", {
					value: online,
					configurable: true,
				});
				win.dispatchEvent(new win.Event(online ? "online" : "offline"));
			});

		visit("/privacy");
		cy.get(STRIP).should("be.visible");
		goOnline(false);
		cy.get('[data-testid="offline-banner"]').should("be.visible");
		cy.get(STRIP).should("not.be.visible");
		goOnline(true);
		cy.get(STRIP).should("be.visible");
	});
});
