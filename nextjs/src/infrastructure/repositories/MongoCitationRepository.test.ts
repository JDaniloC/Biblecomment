// Against an in-memory database: the index and the chapter lengths are queries.
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	cached: [] as { keyParts: string[]; options: unknown }[],
}));

vi.mock("@/lib/conditional-cache", () => ({
	conditionalCache: (fn: unknown, keyParts: string[], options: unknown) => {
		mocks.cached.push({ keyParts, options });
		return fn;
	},
}));

// Invented sentences: nothing here comes from a real comment.
const id = (n: number) => String(n).padStart(24, "0");
const comment = (n: number, text: string, extra: object = {}) => ({
	_id: new mongoose.Types.ObjectId(id(n)),
	verseId: new mongoose.Types.ObjectId(),
	username: "alice",
	bookReference: "Gn 3:1",
	text,
	...extra,
});

let server: MongoMemoryServer;
let repository: import("./MongoCitationRepository").MongoCitationRepository;

beforeAll(async () => {
	server = await MongoMemoryServer.create();
	// The connection reads the address when it is first imported.
	vi.stubEnv("MONGODB_URI", server.getUri("biblecomment-citations"));
	const { MongoCitationRepository } = await import("./MongoCitationRepository");
	const { connectToDatabase } =
		await import("@/infrastructure/database/connection");
	await connectToDatabase();
	const db = mongoose.connection.db;
	if (!db) throw new Error("no database");

	await db.collection("verses").insertMany(
		[
			[1, 30],
			[1, 31],
			[2, 25],
		].map(([chapter, verseNumber]) => ({
			abbrev: "gn",
			chapter,
			verseNumber,
			text: "Texto de teste.",
		})),
	);
	await db.collection("comments").insertMany([
		comment(1, "Como já vimos em Gn 1:2, a terra era nova."),
		comment(2, "Releia Gn 1:31-2:2 e também Gn 1:2.", { hiddenAt: null }),
		comment(3, "Este texto oculto também cita Gn 1:2.", {
			hiddenAt: new Date(),
		}),
		comment(4, "Uma frase sem citação."),
	]);
	repository = new MongoCitationRepository();
}, 120_000);

afterAll(async () => {
	await mongoose.disconnect();
	await server.stop();
	vi.unstubAllEnvs();
}, 120_000);

describe("MongoCitationRepository", () => {
	it("indexes the visible comments under each verse they cite", async () => {
		expect(await repository.index()).toEqual({
			"gn 1:2": [id(1), id(2)],
			"gn 1:31": [id(2)],
			"gn 2:1": [id(2)],
			"gn 2:2": [id(2)],
		});
	});

	it("says how long the asked chapters are", async () => {
		const chapters = [
			{ abbrev: "gn", chapter: 1 },
			{ abbrev: "gn", chapter: 2 },
			{ abbrev: "gn", chapter: 50 },
		];

		expect(await repository.lastVerses(chapters)).toEqual(
			new Map([
				["gn 1", 31],
				["gn 2", 25],
			]),
		);
		expect(await repository.lastVerses([])).toEqual(new Map());
	});

	it("caches the index for five minutes under the citations tag", () => {
		expect(mocks.cached).toEqual([
			{
				keyParts: ["citation-index"],
				options: { revalidate: 300, tags: ["citations"] },
			},
		]);
	});
});
