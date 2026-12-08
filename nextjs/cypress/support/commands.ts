/// <reference types="cypress" />

import type { FoundUser, SeedPayload } from "../tasks/db";
import type { RequestAsResult } from "../tasks/api";

/** Auth.js session cookie; a large token is split into `.0`, `.1`, ... chunks. */
const SESSION_COOKIE = /authjs\.session-token|next-auth\.session-token/;

declare global {
  namespace Cypress {
    interface Chainable {
      /**
       * Reset the test database. Must be MONGODB_URI != prod (enforced by the task).
       */
      resetDb(): Chainable<void>;

      /**
       * Insert fixtures directly into Mongo, bypassing the API.
       * Use this for setup-only data (users to log in as, books/verses to navigate to).
       * For data created by user actions (a comment they post), drive it through the UI/API
       * to actually exercise the production code path.
       */
      seedDb(payload: SeedPayload): Chainable<void>;

      /**
       * Programmatically log in via NextAuth credentials provider, no UI navigation.
       * The user must already exist (via seedDb) with this email/password.
       * Sets the session cookie so subsequent requests are authenticated.
       * Not while a page is open as someone else: see requestAs and leavePage.
       */
      loginAs(email: string, password: string): Chainable<void>;

      /**
       * An API request by this account from outside the browser, as from its
       * own device: the browser's cookies are neither sent nor changed. For
       * what another account does while a page is open (tasks/api.ts).
       */
      requestAs(
        account: { email: string; password: string },
        method: string,
        url: string,
        body?: unknown,
      ): Chainable<RequestAsResult>;

      /**
       * Close the open page before changing account, so that nothing it still
       * has in flight can write its session cookie back.
       */
      leavePage(): Chainable<void>;

      /**
       * The session cookie(s) currently in the jar, to replay later with
       * useSessionCookies (e.g. to prove a session was revoked).
       */
      sessionCookies(): Chainable<Cypress.Cookie[]>;

      /**
       * Replace the jar's cookies with exactly these (a captured session),
       * so the next request is made as that session.
       */
      useSessionCookies(cookies: Cypress.Cookie[]): Chainable<void>;
    }
  }
}

Cypress.Commands.add("resetDb", () => {
  cy.task("db:reset");
});

Cypress.Commands.add("seedDb", (payload: SeedPayload) => {
  cy.task("db:seed", payload);
});

Cypress.Commands.add("loginAs", (email: string, password: string) => {
  // Pre-flight: confirm the user is actually in the test DB with a bcrypt hash.
  // Without this, Auth.js's authorize() returns null and we get an opaque
  // CredentialsSignin error with no actionable info.
  cy.task<FoundUser>("db:findUser", email).then((u) => {
    expect(u.exists, `loginAs(${email}) — user not in test DB. Forgot cy.seedDb()?`).to.be.true;
    // bcrypt hashes are exactly 60 chars: $2[aby]$<cost>$<22-char salt><31-char hash>.
    expect(
      u.passwordHashLength,
      `loginAs(${email}) — stored password is not bcrypt-shaped (length ${u.passwordHashLength}, expected 60)`,
    ).to.eq(60);
  });

  cy.request("/api/auth/csrf").then((csrfRes) => {
    expect(csrfRes.status, "GET /api/auth/csrf").to.eq(200);
    const csrfToken = csrfRes.body.csrfToken as string;
    expect(csrfToken, "csrfToken from /api/auth/csrf").to.be.a("string").and.not.be.empty;

    cy.request({
      method: "POST",
      url: "/api/auth/callback/credentials",
      form: true,
      body: {
        email,
        password,
        csrfToken,
        callbackUrl: "/home",
        json: "true",
      },
      followRedirect: false,
      failOnStatusCode: false,
    }).then((res) => {
      expect(
        res.status,
        `POST /api/auth/callback/credentials (got ${res.status})`,
      ).to.be.oneOf([200, 302]);

      if (res.body && typeof res.body === "object" && typeof res.body.url === "string") {
        expect(
          res.body.url,
          `loginAs(${email}) — Auth.js rejected creds (URL: ${res.body.url})`,
        ).to.not.match(/\/api\/auth\/error/);
      }
    });

    cy.getCookies().then((cookies) => {
      const session = cookies.find((c) =>
        /authjs\.session-token|next-auth\.session-token/.test(c.name),
      );
      expect(
        session,
        `loginAs(${email}) — expected a session cookie. ` +
          `Cookies: ${cookies.map((c) => c.name).join(", ") || "none"}`,
      ).to.exist;
    });
  });
});

Cypress.Commands.add("requestAs", (account, method, url, body) => {
  return cy.task<RequestAsResult>("api:requestAs", {
    baseUrl: Cypress.config("baseUrl"),
    email: account.email,
    password: account.password,
    method,
    url,
    body,
  });
});

Cypress.Commands.add("leavePage", () => {
  cy.window().then((win) => {
    win.location.href = "about:blank";
  });
  cy.location("href").should("eq", "about:blank");
});

Cypress.Commands.add("sessionCookies", () => {
  return cy
    .getCookies()
    .then((cookies) => cookies.filter((c) => SESSION_COOKIE.test(c.name)));
});

Cypress.Commands.add("useSessionCookies", (cookies: Cypress.Cookie[]) => {
  cy.clearCookies();
  cookies.forEach((c) => {
    cy.setCookie(c.name, c.value, {
      path: c.path,
      httpOnly: c.httpOnly,
      secure: c.secure,
      sameSite: c.sameSite,
    });
  });
});

export {};
