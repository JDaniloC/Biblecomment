# Cypress test suite

Integration + E2E tests for the Next.js app. Vitest (`npm test`) covers pure
logic via mocks; Cypress covers what mocks can't — full HTTP roundtrip,
NextAuth session cookies, hydration, and Mongo persistence.

## Prerequisites

You need a separate Mongo database for tests. **Never point Cypress at
production Mongo** — the `db:reset` task wipes collections at the start
of every spec.

Hard guard (since 2026-04-29): every chokepoint that opens a Mongo
connection from Cypress (`cypress/tasks/db.ts`,
`cypress.config.ts:setupNodeEvents`, `scripts/cy-test.js`,
`scripts/dev-with-mongo.js`) calls `assertLocalMongoUri()` and **refuses
to connect to anything other than `127.0.0.1` / `localhost` / `::1` /
`0.0.0.0`**. `mongodb+srv://` (Atlas) is rejected unconditionally. This
is intentionally not env-overridable — see the comment at the top of
`cypress/tasks/safety.ts` for the incident this defends against.

### Local

Run a local Mongo (`docker run -d -p 27017:27017 mongo:7`) and set:

```
MONGODB_URI=mongodb://localhost:27017/biblecomment-cypress
NEXTAUTH_SECRET=any-non-empty-string-for-tests
NEXTAUTH_URL=http://localhost:5050
```

(Cypress runs on port 5050 by default; `npm run dev` uses 3000.)

`npm run cy:test` is the recommended path — it spins up an in-memory
Mongo and bypasses the local install entirely.

## Running

The fastest path is the all-in-one command. It boots an in-process
Mongo (no docker), exports the env vars, builds + starts Next.js, runs
Cypress, and tears everything down — exits with the cypress exit code.

```bash
# Headless full pipeline (CI-equivalent). ~1-2 min cold; ~30s after build cache.
npm run cy:test          # or: yarn cy:test

# Interactive (next dev + cypress open). Live reloads, slower spec startup.
npm run cy:test:dev

# Already have a server up? Skip the orchestrator and run cypress only.
npm run cy:open
npm run cy:run
npx cypress run --spec cypress/e2e/idor-and-rbac.cy.ts
```

The first time `cy:test` runs it will download a Mongo binary (~80MB)
to `%LOCALAPPDATA%\.cache\mongodb-binaries` (Windows) or
`~/.cache/mongodb-binaries` (Linux/macOS). Cached for subsequent runs.

If you'd rather use a Mongo you already have running (faster, no
download), set `MONGODB_URI` yourself and use `cy:open` / `cy:run`
directly. In that case **also export `AUTH_TRUST_HOST=true`** before
starting `next start` — Auth.js v5 refuses requests to non-allowlisted
hosts in production mode, and `localhost` is not auto-trusted. The
`cy:test` orchestrator handles this for you automatically.

## Specs

Status snapshot — keep this in sync as you fill in stubs:

| Spec                       | Status      | Coverage                                                                |
| -------------------------- | ----------- | ----------------------------------------------------------------------- |
| `idor-and-rbac.cy.ts`      | implemented | Locks the 3 original security fixes + CR-1 unique username.             |
| `auth.cy.ts`               | implemented | Register / login (UI + API) / private route guard / logout.             |
| `comments.cy.ts`           | stub        | Owner / non-owner / moderator lifecycle, like/report toggles.           |
| `discussions.cy.ts`        | stub        | Create / answer / owner notification.                                   |
| `mentions.cy.ts`           | stub        | `@username` parser → notification creation; ghost / self filter.        |
| `moderation.cy.ts`         | stub        | RBAC on `/api/moderation/reports`; clear reports; promote moderator.    |
| `search.cy.ts`             | stub        | Debounce; unified verse + comment results; navigation on click.         |

Implemented specs run in CI on every push to `feat/**` and `master`;
stubs use `describe.skip()` so they don't fail the build until you fill
them in.

## Helpers

`cypress/support/commands.ts`:

- `cy.resetDb()` — wipes all collections on the test DB. Call in `beforeEach`.
- `cy.seedDb({ users, books, verses })` — bulk-insert fixtures. Bcrypt-hashes
  passwords automatically.
- `cy.loginAs(email, password)` — programmatic NextAuth login (no UI). Sets
  the session cookie on the test browser context. Much faster than
  navigating `/login` for every test; use it unless you're explicitly
  testing the login form.
- `cy.requestAs(user, method, url, body)` — an API request by another account,
  from outside the browser. Yields `{ status, body }`.
- `cy.leavePage()` — closes the open page.

Don't change the browser's account while a page is open. Auth.js stores the
session cookie again each time it answers the page's `GET /api/auth/session`,
so a late answer puts the old account back and the next `cy.request` goes out
as that account. Use `cy.requestAs` when the page has to stay open, and
`cy.leavePage()` before signing in otherwise.

`cypress/fixtures/`:

- `users.json` — alice (regular), bob (regular), mod (moderator).
  Passwords are plain-text here; `seedDb` hashes them on insert.
- `book-gn.json` — Gênesis with 3 seed verses.

## When tests fail in CI

GitHub Actions uploads `cypress/screenshots/` on failure (7-day retention).
Pull the artifact, look at the file with the spec name in it.
