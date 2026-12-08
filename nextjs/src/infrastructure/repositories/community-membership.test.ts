// Against an in-memory database: what counts as a new request, how an old
// membership row reads, and which past notice counts are decided by the
// queries and the schema.
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const DAY = 24 * 60 * 60 * 1000;

let server: MongoMemoryServer;
let memberships: import("./MongoCommunityMembershipRepository").MongoCommunityMembershipRepository;
let notices: import("./MongoNotificationRepository").MongoNotificationRepository;

beforeAll(async () => {
	server = await MongoMemoryServer.create();
	// The connection reads the address when it is first imported.
	vi.stubEnv("MONGODB_URI", server.getUri("biblecomment-join"));
	const { MongoCommunityMembershipRepository } =
		await import("./MongoCommunityMembershipRepository");
	const { MongoNotificationRepository } =
		await import("./MongoNotificationRepository");
	const { connectToDatabase } =
		await import("@/infrastructure/database/connection");
	await connectToDatabase();
	memberships = new MongoCommunityMembershipRepository();
	notices = new MongoNotificationRepository();
}, 120_000);

afterAll(async () => {
	await mongoose.disconnect();
	await server.stop();
	vi.unstubAllEnvs();
}, 120_000);

describe("a request to participate", () => {
	it("is new only the first time", async () => {
		expect(await memberships.createRequest("u1", "c1")).toBe(true);
		expect(await memberships.createRequest("u1", "c1")).toBe(false);
		expect(await memberships.createRequest("u1", "c2")).toBe(true);
	});
});

describe("a membership row from before there was a status", () => {
	it("reads as approved, however it is looked up", async () => {
		const db = mongoose.connection.db;
		if (!db) throw new Error("no database");
		await db
			.collection("communitymemberships")
			.insertOne({ userId: "u9", communityId: "c1", joinedAt: new Date() });

		expect(await memberships.getStatus("u9", "c1")).toBe("approved");
		expect(await memberships.findOne("u9", "c1")).toMatchObject({
			status: "approved",
			role: "member",
		});
	});
});

describe("a notice already sent", () => {
	const find = (opts?: { resourceId?: string; since?: Date }) =>
		notices.existsFor("alice", "bob", "community_join_requested", opts);

	beforeAll(async () => {
		const db = mongoose.connection.db;
		if (!db) throw new Error("no database");
		await db.collection("notifications").insertOne({
			recipient: "alice",
			actor: "bob",
			type: "community_join_requested",
			resourceType: "community",
			resourceId: "c1",
			message: "Aviso inventado.",
			url: "/communities/alpha",
			read: true,
			createdAt: new Date(Date.now() - 3 * DAY),
		});
	});

	it("is found without narrowing", async () => {
		expect(await find()).toBe(true);
	});

	it("is found for its own group only", async () => {
		expect(await find({ resourceId: "c1" })).toBe(true);
		expect(await find({ resourceId: "c2" })).toBe(false);
	});

	it("is found only when sent since the given time", async () => {
		expect(await find({ since: new Date(Date.now() - 7 * DAY) })).toBe(true);
		expect(await find({ since: new Date(Date.now() - DAY) })).toBe(false);
	});
});
