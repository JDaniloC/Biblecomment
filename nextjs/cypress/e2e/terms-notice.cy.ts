/// <reference types="cypress" />
/**
 * The notice on / and /home that announces a change to the terms of use, as
 * section 10 of the terms promises. The page clock is moved to a day counted
 * from the effective date, so the spec does not expire along with the notice.
 */
import users from "../fixtures/users.json";
import bookFixture from "../fixtures/book-gn.json";
import { TERMS_EFFECTIVE_DATE, TERMS_NOTICE_KEY } from "../../src/lib/terms";

const NOTICE = '[data-testid="terms-notice"]';
const CLOSE = '[aria-label="Fechar aviso sobre os Termos de Uso"]';
const SIGN_UP = "Crie uma conta gratuita";
const INSTALL = '[data-testid="install-banner"]';
const TEXT =
	"Os Termos de Uso mudaram: os comentários publicados podem ser impressos ou salvos em PDF para estudo pessoal e uso na igreja, citando o autor e sem fim comercial.";
const ANDROID_UA =
	"Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

const DAY = 24 * 60 * 60 * 1000;
const START = Date.parse(`${TERMS_EFFECTIVE_DATE}T12:00:00-03:00`);

interface Options {
	/** Days after the terms took effect. */
	day?: number;
	storage?: Record<string, string>;
	userAgent?: string;
}

function visit(path: string, { day = 1, storage, userAgent }: Options = {}) {
	cy.visit(path, {
		onBeforeLoad(win) {
			// Shifted rather than frozen: the tutorial animates against this clock.
			const real = win.Date.now.bind(win.Date);
			const offset = START + day * DAY - real();
			win.Date.now = () => real() + offset;
			for (const [key, value] of Object.entries(storage ?? {})) {
				win.localStorage.setItem(key, value);
			}
			if (userAgent) {
				Object.defineProperty(win.navigator, "userAgent", {
					value: userAgent,
					configurable: true,
				});
			}
		},
	});
}

const box = (el: Element) => el.getBoundingClientRect();

// The notice is in the server's HTML, so give React a moment to take it out
// before saying it is not there.
function expectNoNotice() {
	cy.get("main#main-content").should("be.visible");
	cy.get(NOTICE).should("not.exist");
}

describe("Notice of the change to the terms of use", () => {
	beforeEach(() => {
		cy.resetDb();
		cy.seedDb({
			users: [users.alice],
			books: [bookFixture.book],
			verses: bookFixture.verses,
		});
	});

	it("sits between the header and the sign-up strip on the landing page", () => {
		visit("/");

		cy.get(NOTICE).should("be.visible").and("contain.text", TEXT);
		cy.get(NOTICE).should(($notice) => {
			const doc = $notice[0].ownerDocument;
			const notice = box($notice[0]);
			expect(notice.top, "below the header").to.be.gte(
				box(doc.querySelector("header") as Element).bottom - 1,
			);
			const signUp = Array.from(doc.querySelectorAll("p")).find((p) =>
				p.textContent?.includes(SIGN_UP),
			) as HTMLParagraphElement;
			expect(box(signUp).top, "above the sign-up strip").to.be.gte(
				notice.bottom - 1,
			);
		});

		cy.contains(`${NOTICE} a`, "Ver os Termos").click();
		cy.location("pathname").should("eq", "/terms");
		cy.contains("Vigente a partir de 7 de dezembro de 2026.").should(
			"be.visible",
		);
	});

	it("is announced on /home, signed in or not", () => {
		visit("/home");
		cy.get(NOTICE).should("be.visible").and("contain.text", TEXT);

		cy.loginAs(users.alice.email, users.alice.password);
		visit("/home");
		cy.get(NOTICE).should("be.visible").and("contain.text", TEXT);
	});

	it("stays closed on both pages once closed", () => {
		visit("/home");
		cy.get(CLOSE).click();
		cy.get(NOTICE).should("not.exist");
		cy.window()
			.its("localStorage")
			.invoke("getItem", TERMS_NOTICE_KEY)
			.should("eq", TERMS_EFFECTIVE_DATE);

		// Moving inside the app, then loading each page again.
		cy.get('header a[aria-label="Bible Comment — início"]').click();
		cy.location("pathname").should("eq", "/");
		expectNoNotice();
		visit("/");
		expectNoNotice();
		visit("/home");
		expectNoNotice();
	});

	it("is already settled in the first paint, before the app's scripts run", () => {
		// Only the HTML, its inline scripts and the styles: React never starts.
		cy.intercept({ method: "GET", pathname: /^\/$/ }, (req) => {
			req.headers["accept-encoding"] = "identity";
			req.continue((res) => {
				res.body = String(res.body).replace(
					/<script[^>]*\ssrc=[^>]*><\/script>/g,
					"",
				);
			});
		});

		// A first visit has it from the start, so nothing is pushed down later.
		visit("/");
		cy.get(NOTICE).should("be.visible");

		// Someone who closed it never sees it flash.
		visit("/", { storage: { [TERMS_NOTICE_KEY]: TERMS_EFFECTIVE_DATE } });
		cy.get(NOTICE).should("exist").and("not.be.visible");

		// Nor does anyone after it expired.
		cy.clearLocalStorage();
		visit("/", { day: 31 });
		cy.get(NOTICE).should("exist").and("not.be.visible");
	});

	it("comes back for a change later than the one that was closed", () => {
		visit("/", { storage: { [TERMS_NOTICE_KEY]: "2026-04-01" } });
		cy.get(NOTICE).should("be.visible");
	});

	it("stops by itself 30 days after the terms took effect", () => {
		visit("/", { day: 29 });
		cy.get(NOTICE).should("be.visible");

		visit("/", { day: 31 });
		expectNoNotice();
		visit("/home", { day: 31 });
		expectNoNotice();
	});

	it("gives way to a tutorial", () => {
		cy.loginAs(users.alice.email, users.alice.password);
		visit("/home?tour=1");

		cy.get(".driver-popover").should("be.visible");
		cy.get(NOTICE).should("not.be.visible");
		cy.get(".driver-popover-close-btn").click();
		cy.get(NOTICE).should("be.visible");
	});

	for (const path of ["/", "/home"]) {
		it(`fits a 320px phone with text at 140% on ${path}`, () => {
			cy.viewport(320, 640);
			visit(path, { storage: { "bc-text-scale": "1.4" } });
			// Without this, a text size that is not applied would still pass.
			cy.window().should((win) => {
				expect(win.getComputedStyle(win.document.body).zoom).to.eq("1.4");
			});

			cy.get(NOTICE).should(($notice) => {
				const el = $notice[0];
				const width = el.ownerDocument.documentElement.clientWidth;
				expect(el.scrollWidth, "text wraps").to.be.lte(el.clientWidth);
				expect(box(el).right, "right edge").to.be.lte(width + 1);
				expect(
					box(el.querySelector("button") as Element).right,
					"close button on screen",
				).to.be.lte(width);
				expect(box(el).height, "leaves most of the screen").to.be.lte(320);
			});
			cy.contains(`${NOTICE} a`, "Ver os Termos").should("be.visible");
			cy.get(CLOSE).click();
			cy.get(NOTICE).should("not.exist");
		});
	}

	it("keeps its place below the header when the install strip is there", () => {
		cy.viewport(375, 667);
		visit("/", { userAgent: ANDROID_UA });

		cy.get(INSTALL).should("be.visible");
		cy.get(NOTICE).should(($notice) => {
			const doc = $notice[0].ownerDocument;
			const header = box(doc.querySelector("header") as Element);
			expect(header.top, "install strip above the header").to.be.gte(
				box(doc.querySelector(INSTALL) as Element).bottom - 1,
			);
			expect(box($notice[0]).top, "notice below the header").to.be.gte(
				header.bottom - 1,
			);
		});

		// Each one closes on its own.
		cy.get(CLOSE).click();
		cy.get(INSTALL).should("be.visible");
	});
});
