// The review queue and the text kept from before an edit removed a seal,
// against an in-memory database.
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
	DeleteCommentUseCase,
	SetCommentVerifiedUseCase,
	UpdateCommentUseCase,
} from "@/application/use-cases/CommentUseCases";
import type { ReviewCursor } from "@/domain/entities/CommentReview";
import type { IUserRepository } from "@/domain/repositories/IUserRepository";
import { CommentModel } from "@/infrastructure/database/models/CommentModel";
import { UserModel } from "@/infrastructure/database/models/UserModel";
import { VerifiedTextModel } from "@/infrastructure/database/models/VerifiedTextModel";
import { MongoCommentRepository } from "./MongoCommentRepository";
import { MongoUserDataExportQueries } from "./MongoUserDataExportQueries";

vi.mock("@/infrastructure/database/connection", () => ({
	connectToDatabase: vi.fn(() => Promise.resolve()),
}));

const VERIFIED =
	"A ordem vem antes do descanso, diz a nota que foi verificada.";
const SECOND =
	"A paciência vem antes do descanso, diz a nota depois de editada.";
const THIRD = "A calma vem antes do descanso, diz a nota editada outra vez.";

// "mod" is a moderator; everyone else is a reader.
const users = {
	findByUsername: (username: string) =>
		Promise.resolve({ username, moderator: username === "mod" }),
} as unknown as IUserRepository;

const repo = new MongoCommentRepository();
const verseId = new mongoose.Types.ObjectId();
let server: MongoMemoryServer;

beforeAll(async () => {
	server = await MongoMemoryServer.create();
	await mongoose.connect(server.getUri("review-queue"));
	await CommentModel.init();
}, 120_000);

afterAll(async () => {
	await mongoose.disconnect();
	await server.stop();
});

beforeEach(async () => {
	vi.restoreAllMocks();
	await Promise.all([
		CommentModel.deleteMany({}),
		VerifiedTextModel.deleteMany({}),
		UserModel.deleteMany({}),
	]);
	await UserModel.collection.insertMany(
		["ana", "bia", "mod"].map((username) => ({
			username,
			email: `${username}@example.com`,
		})),
	);
});

/** Runs `first` just before the next call of a model method. */
function beforeNext(
	model: object,
	method: string,
	first: () => Promise<unknown>,
): void {
	const target = model as Record<string, (...args: unknown[]) => unknown>;
	const original = target[method].bind(model);
	vi.spyOn(target, method).mockImplementationOnce((...args: unknown[]) =>
		first().then(() => original(...args)),
	);
}

/** What account deletion does to the account and the name on the comments. */
const anonymise = async () => {
	await UserModel.deleteOne({ username: "ana" });
	await repo.anonymizeByUsername("ana", "[usuário removido]");
};

/** Inserted directly, so each test chooses the dates. */
async function seed(
	fields: Record<string, unknown> = {},
	day = 1,
): Promise<string> {
	const at = new Date(Date.UTC(2025, 0, day));
	const { insertedId } = await CommentModel.collection.insertOne({
		verseId,
		username: "ana",
		onTitle: false,
		bookReference: "Gn 1:1",
		text: VERIFIED,
		tags: [],
		verified: false,
		createdAt: at,
		updatedAt: at,
		...fields,
	});
	return String(insertedId);
}

const sealed = (fields: Record<string, unknown> = {}, day = 1) =>
	seed(
		{ verified: true, verifiedBy: "mod", verifiedAt: new Date(), ...fields },
		day,
	);

const edit = (id: string, text: string, by = "ana", tags: string[] = []) =>
	new UpdateCommentUseCase(repo, users).execute(id, by, text, tags);

const verify = (id: string, seenText: string) =>
	new SetCommentVerifiedUseCase(repo).execute(id, "mod", true, seenText);

const kept = async () =>
	(await VerifiedTextModel.find().lean()).map((doc) => doc.text);

const queue = (limit = 20, cursor: ReviewCursor | null = null) =>
	repo.findForReview({ limit, cursor });

describe("keeping the verified text", () => {
	it("keeps it when an edit removes the seal, and keeps the first one through later edits", async () => {
		const id = await sealed();

		await edit(id, SECOND);
		await edit(id, THIRD);

		expect(await kept()).toEqual([VERIFIED]);
	});

	it("replaces a leftover with the text that was verified last", async () => {
		const id = await sealed({ text: SECOND });
		await VerifiedTextModel.create({
			commentId: id,
			text: VERIFIED,
			editedAt: new Date(),
		});

		await edit(id, THIRD);

		expect(await kept()).toEqual([SECOND]);
	});

	it("keeps nothing when the seal stays or there was none", async () => {
		const onlyCategories = await sealed();
		const byModerator = await sealed({ username: "mod" });
		const neverSealed = await seed();

		await edit(onlyCategories, VERIFIED, "ana", ["exegese"]);
		await edit(byModerator, SECOND, "mod");
		await edit(neverSealed, SECOND);

		expect(await kept()).toEqual([]);
	});

	it.each([
		["verification", (id: string) => verify(id, SECOND)],
		["deletion", (id: string) => repo.delete(id)],
	])(
		"keeps nothing when a %s lands while the edit is being saved",
		async (_, meanwhile) => {
			const id = await sealed();
			beforeNext(VerifiedTextModel, "updateOne", () => meanwhile(id));

			// The edit of a comment that is gone reports a failure of its own.
			await edit(id, SECOND).catch(() => undefined);

			expect(await kept()).toEqual([]);
		},
	);

	it("keeps nothing for an account that is being deleted", async () => {
		const id = await sealed();
		await UserModel.collection.updateOne(
			{ username: "ana" },
			{ $set: { deletion: { requestedAt: new Date() } } },
		);

		// An edit that arrives while the deletion is under way.
		await edit(id, SECOND);

		expect(await kept()).toEqual([]);
	});

	it.each([
		["before the new text is written", CommentModel, "findByIdAndUpdate"],
		["before the old text is kept", VerifiedTextModel, "updateOne"],
	])(
		"keeps nothing when the author is anonymised %s",
		async (_, model, method) => {
			const id = await sealed();
			beforeNext(model, method, anonymise);

			await edit(id, SECOND);

			expect(await kept()).toEqual([]);
		},
	);

	it("keeps it when a rename moves the comment while the edit is being saved", async () => {
		const id = await sealed();
		beforeNext(VerifiedTextModel, "updateOne", async () => {
			await UserModel.collection.updateOne(
				{ username: "ana" },
				{ $set: { username: "ana-maria", renameFrom: "ana" } },
			);
			await repo.anonymizeByUsername("ana", "ana-maria");
		});

		await edit(id, SECOND);

		expect(await kept()).toEqual([VERIFIED]);
	});
});

describe("erasing it", () => {
	let id: string;
	beforeEach(async () => {
		id = await sealed();
		await edit(id, SECOND);
	});

	it("goes when the comment is verified again", async () => {
		await verify(id, SECOND);

		expect(await kept()).toEqual([]);
	});

	it("keeps what was just verified when an edit lands as the old copy is erased", async () => {
		beforeNext(VerifiedTextModel, "deleteMany", async () => {
			// Later than the verification, as any request that follows it.
			await new Promise((resolve) => setTimeout(resolve, 20));
			await edit(id, THIRD);
		});

		await verify(id, SECOND);

		expect(await kept()).toEqual([SECOND]);
	});

	it("goes when the queue is next read, if erasing it failed on verification", async () => {
		vi.spyOn(VerifiedTextModel, "deleteMany").mockImplementationOnce((() =>
			Promise.reject(new Error("connection reset"))) as never);
		await expect(verify(id, SECOND)).rejects.toThrow("connection reset");
		expect(await kept()).toEqual([VERIFIED]);

		await queue();

		expect(await kept()).toEqual([]);
	});

	it("stays while the comment is only hidden, though it leaves the queue", async () => {
		await repo.setHidden(id, true, "mod", "moderator");

		expect((await queue()).items).toEqual([]);
		expect(await kept()).toEqual([VERIFIED]);
	});

	it("stays when verifying is refused because the text changed", async () => {
		await expect(verify(id, VERIFIED)).rejects.toThrow(COMMENT_CHANGED_ERROR);

		expect(await kept()).toEqual([VERIFIED]);
	});

	it.each([
		["its author", "ana", false],
		["a moderator", "mod", true],
	])("goes when %s deletes the comment", async (_, by, isModerator) => {
		await new DeleteCommentUseCase(repo).execute(id, by, isModerator);

		expect(await kept()).toEqual([]);
	});

	it("goes with the author's account, leaving other people's", async () => {
		const other = await sealed({ username: "bia", text: THIRD });
		await edit(other, SECOND, "bia");

		await repo.forgetVerifiedTexts("ana");

		expect(await kept()).toEqual([THIRD]);
	});

	it("stays when the author is renamed", async () => {
		await repo.anonymizeByUsername("ana", "ana-maria");

		expect(await kept()).toEqual([VERIFIED]);
	});
});

describe("who can read it", () => {
	it("is not stored on the comment, so nothing read from comments carries it", async () => {
		const id = await sealed();
		await edit(id, SECOND);

		const reads = [
			await CommentModel.collection.find().toArray(),
			await repo.findById(id),
			await repo.findByVerseId(String(verseId)),
			await repo.findByVerseIdFiltered(String(verseId), null),
			await repo.findByUsername("ana"),
			await repo.findByUsernamePaginated("ana", 1, 10, { includeHidden: true }),
			await repo.findByUsernamesPaginated(["ana"], 1, 10),
			await repo.findAll(),
			await repo.findAllPaginated(1, 10),
			await repo.findManyByIds([id]),
			await repo.findForModeration({ limit: 10, includeHidden: true }),
			await repo.searchByText("descanso"),
			await repo.findPrintableByVerseIds([String(verseId)]),
			await repo.findDailyFeatured(0),
		];

		for (const read of reads) {
			expect(JSON.stringify(read)).toContain("paciência");
			expect(JSON.stringify(read)).not.toContain("ordem");
		}
	});

	it("is handed to the author's data export by comment id", async () => {
		const id = await sealed();
		await edit(id, SECOND);
		const other = await seed();

		const texts =
			await new MongoUserDataExportQueries().verifiedTextsByCommentIds([
				id,
				other,
				"not-an-id",
			]);

		expect([...texts]).toEqual([[id, VERIFIED]]);
	});
});

describe("the queue", () => {
	const ids: Record<string, string> = {};
	const named = (items: { comment: { _id?: string } }[]) =>
		items.map(({ comment }) =>
			Object.keys(ids).find((name) => ids[name] === comment._id),
		);

	beforeEach(async () => {
		// The edited ones are the oldest, to show they still come first.
		ids.editedFirst = await sealed({}, 1);
		ids.editedLast = await sealed({}, 2);
		ids.older = await seed({}, 3);
		ids.newer = await seed({}, 4);
		await seed({ hiddenAt: new Date(), hiddenReason: "moderator" }, 5);
		await sealed({}, 6);
		const hiddenAfterEdit = await sealed({}, 7);
		await edit(ids.editedFirst, SECOND);
		await edit(ids.editedLast, SECOND);
		await edit(hiddenAfterEdit, SECOND);
		await repo.setHidden(hiddenAfterEdit, true, "mod", "moderator");
		// Both edits could land in the same millisecond.
		await VerifiedTextModel.updateOne(
			{ commentId: ids.editedFirst },
			{ editedAt: new Date(Date.UTC(2025, 5, 1)) },
		);
		await VerifiedTextModel.updateOne(
			{ commentId: ids.editedLast },
			{ editedAt: new Date(Date.UTC(2025, 5, 2)) },
		);
	});

	it("lists the latest edits first, then the unsealed newest first, without hidden ones", async () => {
		const page = await queue();

		expect(named(page.items)).toEqual([
			"editedLast",
			"editedFirst",
			"newer",
			"older",
		]);
		expect(page.items.map((i) => i.textWhenVerified)).toEqual([
			VERIFIED,
			VERIFIED,
			undefined,
			undefined,
		]);
		expect(page.items[0]?.editedAt).toEqual(new Date(Date.UTC(2025, 5, 2)));
		expect(page).toMatchObject({ total: 4, editedTotal: 2, nextCursor: null });
	});

	it.each([1, 2, 3, 4])(
		"pages %i at a time without skipping or repeating",
		async (size) => {
			const seen: unknown[] = [];
			let cursor: ReviewCursor | null = null;
			do {
				const page = await queue(size, cursor);
				expect(page.items.length).toBeLessThanOrEqual(size);
				seen.push(...named(page.items));
				cursor = page.nextCursor;
			} while (cursor);

			expect(seen).toEqual(["editedLast", "editedFirst", "newer", "older"]);
		},
	);

	it("carries on after the items of the previous page were verified", async () => {
		const first = await queue(3);
		await verify(ids.editedLast, SECOND);
		await verify(ids.editedFirst, SECOND);
		await verify(ids.newer, VERIFIED);

		const rest = await queue(3, first.nextCursor);

		expect(named(rest.items)).toEqual(["older"]);
		expect(rest).toMatchObject({ total: 1, editedTotal: 0, nextCursor: null });
	});
});

describe("the queue with many comments saved at the same instant", () => {
	// Ties everywhere: only the id can tell the pages apart.
	it.each([7, 20, 45, 100])(
		"serves each one once, %i at a time",
		async (size) => {
			const at = new Date(Date.UTC(2025, 0, 1));
			const edited: string[] = [];
			const plain: string[] = [];
			for (let i = 0; i < 45; i++) edited.push(await sealed());
			for (let i = 0; i < 70; i++) plain.push(await seed());
			await CommentModel.collection.updateMany(
				{ _id: { $in: edited.map((id) => new mongoose.Types.ObjectId(id)) } },
				{ $set: { verified: false, text: SECOND } },
			);
			await VerifiedTextModel.insertMany(
				edited.map((commentId) => ({
					commentId,
					text: VERIFIED,
					editedAt: at,
				})),
			);

			const seen: string[] = [];
			let cursor: ReviewCursor | null = null;
			do {
				const page = await queue(size, cursor);
				seen.push(...page.items.map((i) => i.comment._id ?? ""));
				cursor = page.nextCursor;
			} while (cursor);

			expect(seen).toEqual([...edited.reverse(), ...plain.reverse()]);
		},
	);
});

// The maximum does not count a source, so this comment is exactly at it.
describe("a verified comment that carries a source", () => {
	const BODY = "a".repeat(1000);
	const SOURCED = `${BODY}[Fonte: Autor Inventado, Obra Inventada, p. 3]`;
	const OTHER_PAGE = `${BODY}[Fonte: Autor Inventado, Obra Inventada, p. 7]`;

	it("keeps the seal when only the categories change", async () => {
		const id = await sealed({ text: SOURCED });

		const updated = await edit(id, SOURCED, "ana", ["exegese"]);

		expect(updated).toMatchObject({ verified: true, tags: ["exegese"] });
		expect(await kept()).toEqual([]);
	});

	it("loses it when only the source changes, and waits with both versions", async () => {
		const id = await sealed({ text: SOURCED });

		const updated = await edit(id, OTHER_PAGE);

		expect(updated.verified).toBe(false);
		const { items } = await queue();
		expect(items).toHaveLength(1);
		expect(items[0]).toMatchObject({
			comment: { text: OTHER_PAGE },
			textWhenVerified: SOURCED,
		});
	});
});
