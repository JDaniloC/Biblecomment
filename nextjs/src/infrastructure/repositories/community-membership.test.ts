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
	const { MongoCommunityMembershipRepository: Memberships } =
		await import("./MongoCommunityMembershipRepository");
	const { MongoNotificationRepository } =
		await import("./MongoNotificationRepository");
	const { connectToDatabase } =
		await import("@/infrastructure/database/connection");
	await connectToDatabase();
	memberships = new Memberships();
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
		expect(await memberships.listForUser("u9")).toMatchObject([
			{ status: "approved", role: "member" },
		]);
		expect(await memberships.listApprovedOrdered("c1")).toContainEqual(
			expect.objectContaining({ userId: "u9", status: "approved" }),
		);
	});

	it("is not approved a second time, while a request is", async () => {
		const db = mongoose.connection.db;
		if (!db) throw new Error("no database");
		await db
			.collection("communitymemberships")
			.insertOne({ userId: "u8", communityId: "c1", joinedAt: new Date() });
		await memberships.createRequest("u7", "c1");

		expect(await memberships.setStatus("u8", "c1", "approved")).toBe(false);
		expect(await memberships.setStatus("u7", "c1", "approved")).toBe(true);
	});

	it("leads when its role says so, which a request never does", async () => {
		const db = mongoose.connection.db;
		if (!db) throw new Error("no database");
		await db.collection("communitymemberships").insertOne({
			userId: "u6",
			communityId: "c1",
			role: "moderator",
			joinedAt: new Date(),
		});
		await memberships.createRequest("u5", "c1");
		await memberships.setRole("u5", "c1", "moderator");

		expect(await memberships.isModerator("u6", "c1")).toBe(true);
		expect(await memberships.isModerator("u5", "c1")).toBe(false);
	});

	it("hears of new requests when it helps to lead", async () => {
		const db = mongoose.connection.db;
		if (!db) throw new Error("no database");
		const [creator, helper, asker] = ["marta", "noemi", "lia"].map(
			(username) => ({
				_id: new mongoose.Types.ObjectId(),
				username,
				email: `${username}@x.test`,
				emailVerifiedAt: new Date(),
			}),
		);
		await db.collection("users").insertMany([creator, helper, asker]);
		const community = new mongoose.Types.ObjectId();
		await db.collection("communities").insertOne({
			_id: community,
			slug: "vigias",
			name: "Vigias",
			createdBy: creator._id.toString(),
		});
		await db.collection("communitymemberships").insertOne({
			userId: helper._id.toString(),
			communityId: community.toString(),
			role: "moderator",
			joinedAt: new Date(),
		});
		const { MongoCommunityRepository } =
			await import("./MongoCommunityRepository");
		const { MongoUserRepository } = await import("./MongoUserRepository");
		const { RequestJoinCommunityUseCase } =
			await import("@/application/use-cases/CommunityUseCases");

		await new RequestJoinCommunityUseCase(
			new MongoCommunityRepository(),
			memberships,
			new MongoUserRepository(),
			notices,
		).execute({ slug: "vigias", userId: asker._id.toString() });

		const told = await db
			.collection("notifications")
			.find({ actor: "lia" })
			.toArray();
		expect(told.map((row) => row.recipient).sort()).toEqual(["marta", "noemi"]);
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
