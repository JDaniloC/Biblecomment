// Against an in-memory database: when each group last had a comment, and who is
// listed as participating, are decided by the queries.
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

let server: MongoMemoryServer;
let lastComments: (ids: string[]) => Promise<Record<string, string>>;
let membersOf: (slug: string) => Promise<(string | null)[]>;

const GROUPS = ["vigias", "jovens", "vazio"].map((slug) => ({
	_id: new mongoose.Types.ObjectId(),
	slug,
	name: slug,
}));
const [VIGIAS, JOVENS, VAZIO] = GROUPS.map((group) => group._id.toString());

const PEOPLE = ["ana", "bia", "caio", "davi", "lia"].map((username) => ({
	_id: new mongoose.Types.ObjectId(),
	username,
	email: `${username}@x.test`,
}));
const idOf = (username: string) =>
	PEOPLE.find((row) => row.username === username)?._id.toString() ?? "";

const day = (number: number) =>
	new Date(`2026-11-${String(number).padStart(2, "0")}T12:00:00.000Z`);

const note = (username: string, number: number, extra: object = {}) => ({
	username,
	text: "Nota inventada.",
	bookReference: "Gn 1:1",
	tags: [],
	createdAt: day(number),
	updatedAt: day(number),
	...extra,
});

beforeAll(async () => {
	server = await MongoMemoryServer.create();
	// The connection reads the address when it is first imported.
	vi.stubEnv("MONGODB_URI", server.getUri("biblecomment-activity"));
	const { connectToDatabase } =
		await import("@/infrastructure/database/connection");
	const { MongoCommentRepository } = await import("./MongoCommentRepository");
	const { MongoCommunityRepository } =
		await import("./MongoCommunityRepository");
	const { MongoCommunityMembershipRepository: MembershipRepo } =
		await import("./MongoCommunityMembershipRepository");
	const { MongoUserRepository } = await import("./MongoUserRepository");
	const { LastCommentByGroupUseCase } =
		await import("@/application/use-cases/GroupListUseCases");
	const { ListCommunityMembersUseCase } =
		await import("@/application/use-cases/CommunityUseCases");
	await connectToDatabase();

	const db = mongoose.connection.db;
	if (!db) throw new Error("no database");
	await db.collection("users").insertMany(PEOPLE);
	await db
		.collection("communities")
		.insertMany(GROUPS.map((group) => ({ ...group, createdBy: idOf("ana") })));
	const row = (username: string, communityId: string, extra: object) => ({
		userId: idOf(username),
		communityId,
		joinedAt: day(1),
		...extra,
	});
	await db.collection("communitymemberships").insertMany([
		row("ana", VIGIAS, { status: "approved", role: "moderator" }),
		// Written without a status, which counts as participating.
		row("bia", VIGIAS, {}),
		row("davi", VIGIAS, { status: "pending" }),
		row("caio", JOVENS, { status: "approved" }),
		row("lia", VAZIO, { status: "approved" }),
	]);
	await db
		.collection("comments")
		.insertMany([
			note("ana", 2),
			note("bia", 5),
			note("ana", 9, { hiddenAt: day(10) }),
			note("davi", 20),
			note("caio", 7),
			note("lia", 8, { hiddenAt: day(10) }),
		]);

	const useCase = new LastCommentByGroupUseCase(
		new MongoCommentRepository(),
		new MembershipRepo(),
		new MongoUserRepository(),
	);
	lastComments = (ids) => useCase.execute(ids);
	const members = new ListCommunityMembersUseCase(
		new MongoCommunityRepository(),
		new MembershipRepo(),
		new MongoUserRepository(),
	);
	membersOf = async (slug) =>
		(await members.execute(slug)).map((member) => member.username);
}, 120_000);

afterAll(async () => {
	await mongoose.disconnect();
	await server.stop();
	vi.unstubAllEnvs();
}, 120_000);

describe("the latest comment of each group", () => {
	it("is the newest visible one by someone who participates", async () => {
		expect(await lastComments([VIGIAS, JOVENS, VAZIO])).toEqual({
			[VIGIAS]: day(5).toISOString(),
			[JOVENS]: day(7).toISOString(),
		});
	});

	it("is nothing to ask for without groups", async () => {
		expect(await lastComments([])).toEqual({});
	});
});

describe("the people of a group", () => {
	it("include a participant without a status, not a request", async () => {
		expect(await membersOf("vigias")).toEqual(["ana", "bia"]);
	});
});
