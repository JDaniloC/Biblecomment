/// <reference types="cypress" />
/** Moving between books and chapters without going through /home. */
import users from "../fixtures/users.json";
import bookFixture from "../fixtures/book-gn.json";

const exodus = {
  abbrev: "ex",
  name: "Êxodo",
  chapters: 40,
  testament: "VT",
  group: "Pentateuco",
  author: "Moisés",
};

const allToursDone = ["chapter-v1", "home-v1", "communities-v1", "discussions-v1", "profile-v1"];

function seedToursDone(win: Cypress.AUTWindow) {
  win.localStorage.setItem("tutorialsCompleted", JSON.stringify(allToursDone));
}

const visit = (path: string) => cy.visit(path, { onBeforeLoad: seedToursDone });

// The buttons are server-rendered, so a click before hydration is lost. The header
// label only says where we are after the client has fetched the books.
const waitForHydration = (label: string) =>
  cy.get('[data-testid="header-books-button"]').should("contain.text", label);

describe("book navigation", () => {
  beforeEach(() => {
    cy.resetDb();
    cy.seedDb({
      users: [{ ...users.alice, tutorialsCompleted: allToursDone }],
      books: [bookFixture.book, exodus],
      verses: bookFixture.verses,
    });
  });

  describe("on a computer", () => {
    beforeEach(() => cy.viewport(1280, 800));

    it("opens the books beside the reading and goes to another chapter", () => {
      visit("/verses/gn/1");
      cy.get('[data-testid="book-navigator"]').should("not.exist"); // only on click

      cy.get('[data-testid="header-books-button"]').should("contain.text", "Gênesis 1").click();
      cy.get('[data-testid="book-navigator"]').should("be.visible");
      cy.location("pathname").should("eq", "/verses/gn/1");
      cy.findByLabelText("Gênesis 1").should("have.attr", "aria-current", "page");
      // A drawer from under the header to the bottom of the screen, whatever the list's length.
      cy.get('[data-testid="book-navigator"]').should(($d) => {
        const box = $d[0].getBoundingClientRect();
        expect(box.top, "top").to.be.closeTo(68, 2);
        expect(box.bottom, "bottom").to.be.closeTo(800, 2);
        expect(box.width, "width").to.be.closeTo(320, 2);
      });
      cy.findByLabelText("Fechar livros").should("be.visible");

      cy.get('[data-testid="nav-book-ex"]').click();
      cy.findByLabelText("Êxodo 3").click();
      cy.location("pathname").should("eq", "/verses/ex/3");
      cy.get('[data-testid="book-navigator"]').should("not.exist");
      cy.get('[data-testid="header-books-button"]').should("contain.text", "Êxodo 3");
    });

    it("searches without accents and closes with Escape", () => {
      cy.loginAs(users.alice.email, users.alice.password);
      visit("/home");
      cy.get('[data-testid="header-books-button"]').should("contain.text", "Livros").click();
      cy.findByLabelText("Buscar livro", { selector: "#book-navigator-search" }).type("exodo");
      cy.get('[data-testid="nav-book-gn"]').should("not.exist");
      cy.findByLabelText("Êxodo 1").should("be.visible"); // the only match opens itself
      cy.get("body").type("{esc}");
      cy.get('[data-testid="book-navigator"]').should("not.exist");
      cy.location("pathname").should("eq", "/home");
    });

    it("steps through chapters with the floating arrows, into the next book", () => {
      visit("/verses/gn/49");
      cy.get('[data-testid="chapter-arrow-next"]').should("be.visible").click();
      cy.location("pathname").should("eq", "/verses/gn/50");
      cy.get('[data-testid="chapter-arrow-next"]')
        .should("have.attr", "aria-label", "Próximo capítulo: Êxodo 1")
        .click();
      cy.location("pathname").should("eq", "/verses/ex/1");
      cy.get('[data-testid="chapter-arrow-prev"]').click();
      cy.location("pathname").should("eq", "/verses/gn/50");
    });

    it("has no previous arrow on the first chapter, and hides the arrows beside a side panel", () => {
      visit("/verses/gn/1");
      cy.get('[data-testid="chapter-arrow-next"]').should("be.visible");
      cy.get('[data-testid="chapter-arrow-prev"]').should("not.exist");

      waitForHydration("Gênesis 1").click();
      cy.get('[data-testid="chapter-arrow-next"]').should("not.exist");
      cy.findByLabelText("Fechar livros").click();

      cy.get('[data-testid="verse-text"]').first().click();
      cy.get('[data-testid="comments-sidebar"]').should("be.visible");
      cy.get('[data-testid="chapter-arrow-next"]').should("not.exist");
    });
  });

  describe("on a phone", () => {
    beforeEach(() => cy.viewport(390, 844));

    it("opens the books over the page from the tab bar, and Início still goes home", () => {
      cy.loginAs(users.alice.email, users.alice.password);
      visit("/verses/gn/1");
      cy.get('[data-testid="chapter-arrow-next"]').should("not.be.visible");
      waitForHydration("Gênesis 1"); // hidden on phones, but still updated

      cy.get('[data-testid="tab-livros"]').click();
      cy.get('[data-testid="book-navigator"]').should("be.visible");
      cy.location("pathname").should("eq", "/verses/gn/1");
      cy.get('[data-testid="nav-book-ex"]').click();
      cy.findByLabelText("Êxodo 2").click();
      cy.location("pathname").should("eq", "/verses/ex/2");
      cy.get('[data-testid="book-navigator"]').should("not.exist");

      // The tab bar stays reachable under the panel: Livros closes it again.
      cy.get('[data-testid="tab-livros"]').click();
      cy.get('[data-testid="book-navigator"]').should("be.visible");
      cy.get('[data-testid="tab-livros"]').click();
      cy.get('[data-testid="book-navigator"]').should("not.exist");

      cy.get('[data-testid="tab-inicio"]').click();
      cy.location("pathname").should("eq", "/home");
    });
  });
});
