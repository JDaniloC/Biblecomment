// The verification seal against a real (in-memory) database: it only ever sits
// on a text a moderator read, whichever of two requests lands first.
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import {
	COMMENT_CHANGED_ERROR,
	SetCommentVerifiedUseCase,
	UpdateCommentUseCase,
} from "@/application/use-cases/CommentUseCases";
import type { IUserRepository } from "@/domain/repositories/IUserRepository";
import { CommentModel } from "@/infrastructure/database/models/CommentModel";
import { MongoCommentRepository } from "./MongoCommentRepository";

vi.mock("@/infrastructure/database/connection", () => ({
	connectToDatabase: vi.fn(() => Promise.resolve()),
}));

const READ = "Texto lido por quem verifica.";
const NEW = "Texto que ninguém leu ainda.";
const UNSEALED = { verified: false };

const users = {
	findByUsername: () => Promise.resolve({ username: "ana", moderator: false }),
} as unknown as IUserRepository;

let server: MongoMemoryServer;
let repo: MongoCommentRepository;
let id: string;

beforeAll(async () => {
	server = await MongoMemoryServer.create();
	await mongoose.connect(server.getUri("verification-seal"));
}, 120_000);

afterAll(async () => {
	await mongoose.disconnect();
	await server.stop();
});

beforeEach(async () => {
	await CommentModel.deleteMany({});
	repo = new MongoCommentRepository();
	const comment = await CommentModel.create({
		verseId: new mongoose.Types.ObjectId(),
		username: "ana",
		bookReference: "Gn 1:1",
		text: READ,
		tags: [],
	});
	id = String(comment._id);
});

const stored = () => CommentModel.findById(id).orFail().lean().exec();
const edit = (text: string, tags: string[] = []) =>
	new UpdateCommentUseCase(repo, users).execute(id, "ana", text, tags);
const setSeal = (verified: boolean, seenText?: string) =>
	new SetCommentVerifiedUseCase(repo).execute(id, "bia", verified, seenText);

/** Runs `meanwhile` right before the repository's next call to `method`. */
function before(
	method: "update" | "setVerified",
	meanwhile: () => Promise<unknown>,
) {
	const original = repo[method].bind(repo) as (
		...args: unknown[]
	) => Promise<unknown>;
	vi.spyOn(repo, method).mockImplementationOnce((async (...args: unknown[]) => {
		await meanwhile();
		return original(...args);
	}) as never);
}

describe("editing", () => {
	it("leaves no seal when a verification lands while the edit is being saved", async () => {
		before("update", () => repo.setVerified(id, true, "bia"));

		await edit(NEW);

		const doc = await stored();
		expect(doc).toMatchObject({ ...UNSEALED, text: NEW });
		expect(doc.verifiedBy).toBeUndefined();
		expect(doc.verifiedAt).toBeUndefined();
	});

	it("keeps the seal when only the categories change", async () => {
		await setSeal(true, READ);

		await edit(READ, ["exegese"]);

		expect(await stored()).toMatchObject({ verified: true, verifiedBy: "bia" });
	});
});

describe("verifying from a screen loaded before an edit", () => {
	it("removes the seal when asked to remove it, even if it is already gone", async () => {
		await setSeal(true, READ);
		await edit(NEW);

		await setSeal(false);

		expect(await stored()).toMatchObject(UNSEALED);
	});

	it("does not seal a text the moderator has not seen", async () => {
		await edit(NEW);

		await expect(setSeal(true, READ)).rejects.toThrow(COMMENT_CHANGED_ERROR);
		expect(await stored()).toMatchObject(UNSEALED);
	});

	it("does not seal a text that changed while the request was running", async () => {
		before("setVerified", () => edit(NEW));

		await expect(setSeal(true, READ)).rejects.toThrow(COMMENT_CHANGED_ERROR);
		expect(await stored()).toMatchObject({ ...UNSEALED, text: NEW });
	});

	it("seals the text the moderator saw", async () => {
		await setSeal(true, `${READ}\n`);

		expect(await stored()).toMatchObject({ verified: true, verifiedBy: "bia" });
	});
});
