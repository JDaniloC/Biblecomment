// A search text or a user name may hold a null character (%00 in an address,
// \u0000 in a body). Routes and pages treat it as any other character that
// matches nothing, against an in-memory database.
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CommentModel } from "@/infrastructure/database/models/CommentModel";
import { VerseModel } from "@/infrastructure/database/models/VerseModel";
import { MongoUserRepository } from "@/infrastructure/repositories/MongoUserRepository";

const reader = vi.hoisted(() => ({
	id: "0123456789abcdef01234567",
	email: "mod@example.com",
	username: "mod",
	moderator: true,
}));

vi.mock("@/infrastructure/database/connection", () => ({
	connectToDatabase: vi.fn(() => Promise.resolve()),
}));
vi.mock("next/cache", () => ({ unstable_cache: (run: unknown) => run }));
vi.mock("@/lib/auth", () => ({
	auth: vi.fn(() => Promise.resolve({ user: reader })),
}));
vi.mock("@/lib/logger", () => ({
	logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("./u/[username]/PublicProfileClient", () => ({ default: vi.fn() }));
vi.mock("./u/[username]/_components/FollowListClient", () => ({
	default: vi.fn(),
}));

const search = await import("./api/search/route");
const unified = await import("./api/search/unified/route");
const verseSearch = await import("./api/search/verses/route");
const discussions = await import("./api/discussions/route");
const groups = await import("./api/communities/route");
const groupNotes = await import("./api/communities/[slug]/comments/route");
const allNotes = await import("./api/moderation/comments/route");
const accounts = await import("./api/moderation/users/route");
const profile = await import("./api/users/[username]/route");
const profileNotes = await import("./api/users/[username]/comments/route");
const followers = await import("./api/users/[username]/followers/route");
const following = await import("./api/users/[username]/following/route");
const profilePage = await import("./u/[username]/page");
const followersPage = await import("./u/[username]/followers/page");
const followingPage = await import("./u/[username]/following/page");
const restore = await import("./api/backup/users/route");
const register = await import("./api/users/route");

const NAME = "a\u0000b";

/** A JSON body; the character travels as \u0000. */
const sent = (body: unknown) =>
	new Request("http://localhost/api", {
		method: "POST",
		body: JSON.stringify(body),
	});

let server: MongoMemoryServer;

beforeAll(async () => {
	server = await MongoMemoryServer.create();
	await mongoose.connect(server.getUri("null-characters"));
	// The moderation search needs the text index.
	await CommentModel.init();
	const verse = await VerseModel.create({
		abbrev: "gn",
		chapter: 1,
		verseNumber: 1,
		text: "ab",
	});
	await CommentModel.create({
		verseId: verse._id,
		username: reader.username,
		bookReference: "Gn 1:1",
		text: "ab",
		tags: [],
	});
	await mongoose.connection.collection("users").insertOne({
		_id: new mongoose.Types.ObjectId(reader.id),
		username: reader.username,
		email: reader.email,
		moderator: true,
		createdAt: new Date(),
	});
	const group = await mongoose.connection
		.collection("communities")
		.insertOne({ slug: "alpha", name: "Alpha", createdBy: reader.id });
	await mongoose.connection.collection("communitymemberships").insertOne({
		userId: reader.id,
		communityId: String(group.insertedId),
		status: "approved",
	});
}, 120_000);

afterAll(async () => {
	await mongoose.disconnect();
	await server.stop();
});

const asked = (query: string) => new Request(`http://localhost/api?${query}`);
const named = { params: Promise.resolve({ username: NAME }) };

describe("a search text with a null character", () => {
	it.each([
		{ path: "search?text", get: () => search.GET(asked("text=a%00b")) },
		{ path: "search/unified?q", get: () => unified.GET(asked("q=a%00b")) },
		{ path: "search/unified?q=@", get: () => unified.GET(asked("q=@a%00b")) },
		{
			path: "search/verses?q",
			get: () => verseSearch.GET(asked("q=a%00b")),
		},
		{ path: "discussions?q", get: () => discussions.GET(asked("q=a%00b")) },
		{ path: "communities?q", get: () => groups.GET(asked("q=a%00b")) },
		{
			path: "communities/[slug]/comments?q",
			get: () =>
				groupNotes.GET(asked("q=a%00b"), {
					params: Promise.resolve({ slug: "alpha" }),
				}),
		},
		{
			path: "moderation/comments?q",
			get: () => allNotes.GET(asked("q=a%00b")),
		},
		{ path: "moderation/users?q", get: () => accounts.GET(asked("q=a%00b")) },
	])("GET /api/$path answers 200 and finds nothing", async ({ get }) => {
		const res = await get();

		expect(res.status).toBe(200);
		// Neither the verse nor the comment written "ab" is a match.
		expect(await res.text()).not.toContain('"ab"');
	});
});

describe("a user name with a null character", () => {
	it.each([
		{
			path: "[username]",
			get: () => profile.GET(asked(""), named),
			status: 404,
		},
		{
			path: "[username]/comments",
			get: () => profileNotes.GET(asked(""), named),
			status: 200,
		},
		{
			path: "[username]/followers",
			get: () => followers.GET(asked(""), named),
			status: 404,
		},
		{
			path: "[username]/following",
			get: () => following.GET(asked(""), named),
			status: 404,
		},
	])("GET /api/users/$path answers $status", async ({ get, status }) => {
		expect((await get()).status).toBe(status);
	});

	it.each([
		{ path: "u/[username]", page: profilePage.default },
		{ path: "u/[username]/followers", page: followersPage.default },
		{ path: "u/[username]/following", page: followingPage.default },
	])("/$path is the not-found page", async ({ page }) => {
		await expect(page(named)).rejects.toMatchObject({
			digest: expect.stringContaining("404"),
		});
	});

	// Sign-in, sign-up, follow and restore look names up through these.
	it("belongs to no account", async () => {
		const accountsByName = new MongoUserRepository();

		await expect(accountsByName.findByUsername(NAME)).resolves.toBeNull();
		await expect(accountsByName.isUsernameHeld(NAME)).resolves.toBe(false);
	});

	it("is skipped by a restore as a name that cannot be used", async () => {
		const res = await restore.POST(
			sent([{ email: "bia@example.com", username: NAME }]),
		);

		expect(res.status).toBe(201);
		expect(await res.json()).toMatchObject({
			created: 0,
			skipped: { invalidUsername: 1 },
		});
	});

	it("can be written in the display name of a new account", async () => {
		const res = await register.POST(
			sent({
				email: "rute@example.com",
				displayName: NAME,
				password: "invented-pass",
				acceptedTerms: true,
			}),
		);

		expect(res.status).toBe(201);
	});
});
