// Every route that reads a body answers 400 to one it cannot read. Each reads it
// right after checking the session, so no database is involved.
import { describe, expect, it, vi } from "vitest";
import type * as session from "@/lib/get-session";

const moderator = vi.hoisted(() => ({
	id: "0123456789abcdef01234567",
	email: "mod@example.com",
	name: "mod",
	username: "mod",
	moderator: true,
}));

vi.mock("@/lib/get-session", async (importOriginal) => ({
	...(await importOriginal<typeof session>()),
	getSessionUser: vi.fn(() => Promise.resolve(moderator)),
	getActiveSessionUser: vi.fn(() => Promise.resolve(moderator)),
}));
vi.mock("@/lib/auth", () => ({
	auth: vi.fn(() => Promise.resolve({ user: moderator })),
}));
vi.mock("@/lib/logger", () => ({
	logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

const books = await import("./books/route");
const backupComments = await import("./backup/comments/route");
const backupDiscussions = await import("./backup/discussions/route");
const backupErasures = await import("./backup/erasures/route");
const backupUsers = await import("./backup/users/route");
const comment = await import("./comments/[id]/route");
const groups = await import("./communities/route");
const group = await import("./communities/[slug]/route");
const readingPlan = await import("./config/reading-plan/route");
const discussions = await import("./discussion/[abbrev]/route");
const discussion = await import("./discussion/[abbrev]/[id]/route");
const answer =
	await import("./discussion/[abbrev]/[id]/answers/[answerId]/route");
const reminder = await import("./me/reading-reminder/route");
const accounts = await import("./moderation/users/route");
const push = await import("./push/subscribe/route");
const users = await import("./users/route");
const importNotes = await import("./users/me/import/route");
const password = await import("./users/me/password/route");
const siteModerator = await import("./users/moderator/route");
const verses = await import("./verses/route");
const verse = await import("./verses/[id]/route");

const address = {
	params: Promise.resolve({
		id: "0123456789abcdef01234567",
		abbrev: "gn",
		answerId: "0123456789abcdef01234567",
		slug: "alpha",
	}),
};

type Handler = (req: Request) => Promise<Response>;

const routes: [string, Handler][] = [
	["POST books", books.POST],
	["POST backup/comments", backupComments.POST],
	["POST backup/discussions", backupDiscussions.POST],
	["POST backup/erasures", backupErasures.POST],
	["POST backup/users", backupUsers.POST],
	["POST comments/[id]", (req) => comment.POST(req, address)],
	["PATCH comments/[id]", (req) => comment.PATCH(req, address)],
	["POST communities", groups.POST],
	["PATCH communities/[slug]", (req) => group.PATCH(req, address)],
	["PUT config/reading-plan", readingPlan.PUT],
	["POST discussion/[abbrev]", (req) => discussions.POST(req, address)],
	["PATCH discussion/[abbrev]/[id]", (req) => discussion.PATCH(req, address)],
	["PATCH .../answers/[answerId]", (req) => answer.PATCH(req, address)],
	["PUT me/reading-reminder", reminder.PUT],
	["PATCH moderation/users", accounts.PATCH],
	["POST push/subscribe", push.POST],
	["DELETE push/subscribe", push.DELETE],
	["POST users", users.POST],
	["PATCH users", users.PATCH],
	["DELETE users", users.DELETE],
	["POST users/me/import", importNotes.POST],
	["POST users/me/password", password.POST],
	["PATCH users/moderator", siteModerator.PATCH],
	["POST verses", verses.POST],
	["PATCH verses/[id]", (req) => verse.PATCH(req, address)],
];

describe.each(routes)("%s", (_route, handle) => {
	it.each([
		["cut short", '{"name":'],
		["empty", ""],
		["null", "null"],
	])("answers 400 to a body that is %s", async (_kind, body) => {
		const res = await handle(
			new Request("http://localhost/api", { method: "POST", body }),
		);

		expect(res.status).toBe(400);
	});
});
