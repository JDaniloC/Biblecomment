// What each route answers to a number written in the address, against an
// in-memory database.
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CommentLikeModel } from "@/infrastructure/database/models/CommentLikeModel";
import { CommentModel } from "@/infrastructure/database/models/CommentModel";
import { VerseModel } from "@/infrastructure/database/models/VerseModel";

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

const bookVerses = await import("./books/[abbrev]/verses/[chapter]/route");
const byChapter = await import("./comments/[id]/[chapter]/route");
const byVerse = await import("./comments/[id]/[chapter]/[verse]/route");
const readChapter = await import("./comments/chapter/[abbrev]/[chapter]/route");
const readVerse =
	await import("./comments/chapter/[abbrev]/[chapter]/[verse]/route");
const citing =
	await import("./comments/citing/[abbrev]/[chapter]/[verse]/route");
const comments = await import("./comments/route");
const users = await import("./users/route");
const favorites = await import("./users/favorites/route");
const reports = await import("./moderation/reports/route");
const groups = await import("./communities/route");
const groupNotes = await import("./communities/[slug]/comments/route");
const profileNotes = await import("./users/[username]/comments/route");
const followers = await import("./users/[username]/followers/route");
const following = await import("./users/[username]/following/route");

const REFUSED = ["gn", "0", "-1", "1abc", "1.5", "201", "99999999999999999999"];

const request = () => new Request("http://localhost/api");
const inGenesis = <Numbers extends object>(numbers: Numbers) => ({
	params: Promise.resolve({ id: "gn", abbrev: "gn", ...numbers }),
});

let server: MongoMemoryServer;

beforeAll(async () => {
	server = await MongoMemoryServer.create();
	await mongoose.connect(server.getUri("address-numbers"));
	const verse = await VerseModel.create({
		abbrev: "gn",
		chapter: 1,
		verseNumber: 1,
		text: "No princípio.",
	});
	const note = await CommentModel.create({
		verseId: verse._id,
		username: reader.username,
		bookReference: "Gn 1:1",
		text: "Uma nota inventada.",
		tags: [],
	});
	await CommentLikeModel.create({ userId: reader.id, commentId: note._id });

	// The reader and one other account follow each other, in one group.
	const readerId = new mongoose.Types.ObjectId(reader.id);
	const otherId = new mongoose.Types.ObjectId();
	await mongoose.connection.collection("users").insertMany([
		{
			_id: readerId,
			username: reader.username,
			email: reader.email,
			createdAt: new Date(),
		},
		{
			_id: otherId,
			username: "ana",
			email: "ana@example.com",
			createdAt: new Date(),
		},
	]);
	await mongoose.connection.collection("follows").insertMany([
		{ followerId: reader.id, followingId: String(otherId) },
		{ followerId: String(otherId), followingId: reader.id },
	]);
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

describe.each([
	{
		path: "books/[abbrev]/verses/[chapter]",
		get: (chapter: string) => bookVerses.GET(request(), inGenesis({ chapter })),
	},
	{
		path: "comments/[id]/[chapter]",
		get: (chapter: string) => byChapter.GET(request(), inGenesis({ chapter })),
	},
	{
		path: "comments/chapter/[abbrev]/[chapter]",
		get: (chapter: string) =>
			readChapter.GET(request(), inGenesis({ chapter })),
	},
])("GET /api/$path", ({ get }) => {
	it.each(REFUSED)("answers 400 to chapter %s", async (chapter) => {
		expect((await get(chapter)).status).toBe(400);
	});

	it("answers 200 to chapter 1", async () => {
		expect((await get("1")).status).toBe(200);
	});
});

describe.each([
	{
		path: "comments/[id]/[chapter]/[verse]",
		get: (chapter: string, verse: string) =>
			byVerse.GET(request(), inGenesis({ chapter, verse })),
	},
	{
		path: "comments/chapter/[abbrev]/[chapter]/[verse]",
		get: (chapter: string, verse: string) =>
			readVerse.GET(request(), inGenesis({ chapter, verse })),
	},
	{
		path: "comments/citing/[abbrev]/[chapter]/[verse]",
		get: (chapter: string, verse: string) =>
			citing.GET(request(), inGenesis({ chapter, verse })),
	},
])("GET /api/$path", ({ get }) => {
	it.each(REFUSED)("answers 400 to chapter %s", async (chapter) => {
		expect((await get(chapter, "1")).status).toBe(400);
	});

	it.each(REFUSED)("answers 400 to verse %s", async (verse) => {
		expect((await get("1", verse)).status).toBe(400);
	});

	it("answers 200 to chapter 1, verse 1", async () => {
		expect((await get("1", "1")).status).toBe(200);
	});
});

describe.each([
	{ path: "comments", get: comments.GET },
	{ path: "users", get: users.GET },
	{ path: "users/favorites", get: favorites.GET },
])("GET /api/$path?pages=", ({ get }) => {
	const answer = async (page: string) => {
		const res = await get(new Request(`http://localhost/api?pages=${page}`));
		return { status: res.status, body: await res.json() };
	};

	it.each(["0", "-1", "abc"])("reads %s as the first page", async (page) => {
		const first = await answer("1");

		expect(first.status).toBe(200);
		expect(await answer(page)).toEqual(first);
	});
});

const ofReader = { params: Promise.resolve({ username: reader.username }) };

describe.each([
	{ path: "communities", get: (req: Request) => groups.GET(req) },
	{
		path: "communities/[slug]/comments",
		get: (req: Request) =>
			groupNotes.GET(req, { params: Promise.resolve({ slug: "alpha" }) }),
	},
	{
		path: "users/[username]/comments",
		get: (req: Request) => profileNotes.GET(req, ofReader),
	},
	{
		path: "users/[username]/followers",
		get: (req: Request) => followers.GET(req, ofReader),
	},
	{
		path: "users/[username]/following",
		get: (req: Request) => following.GET(req, ofReader),
	},
])("GET /api/$path?page=", ({ get }) => {
	const answer = async (page: string) => {
		const res = await get(new Request(`http://localhost/api?page=${page}`));
		return { status: res.status, body: await res.json() };
	};

	it.each(["0", "-1", "abc", ""])(
		"reads %s as the first page",
		async (page) => {
			const first = await answer("1");

			expect(first.status).toBe(200);
			expect(await answer(page)).toEqual(first);
		},
	);
});

describe("GET /api/comments/[id]/[chapter]", () => {
	it("lists the comments of the chapter by kind", async () => {
		const res = await byChapter.GET(request(), inGenesis({ chapter: "1" }));
		const body = await res.json();

		expect(body.titleComments).toEqual([]);
		expect(body.verseComments).toHaveLength(1);
	});
});

describe("GET /api/moderation/reports?page=", () => {
	it("answers an empty list far past the last page", async () => {
		const res = await reports.GET(
			new Request("http://localhost/api?page=99999999999999999999"),
		);

		expect(res.status).toBe(200);
		expect((await res.json()).items).toEqual([]);
	});
});
