// What a discussion shows of a comment moderation has hidden, against an
// in-memory database.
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
import { DeleteCommentUseCase } from "@/application/use-cases/CommentUseCases";
import { ImportDiscussionsUseCase } from "@/application/use-cases/BackupUseCases";
import type { IUserRepository } from "@/domain/repositories/IUserRepository";
import { CommentModel } from "@/infrastructure/database/models/CommentModel";
import { DiscussionModel } from "@/infrastructure/database/models/DiscussionModel";
import { BackupDiscussionsSchema } from "@/lib/schemas";
import { MongoCommentRepository } from "./MongoCommentRepository";
import { MongoDiscussionRepository } from "./MongoDiscussionRepository";
import { MongoUserDataExportQueries } from "./MongoUserDataExportQueries";

vi.mock("@/infrastructure/database/connection", () => ({
	connectToDatabase: vi.fn(() => Promise.resolve()),
}));

const NOTICE = "Este comentário foi ocultado pela moderação.";
const TEXT = "Uma nota inventada sobre a paciência.";
const RAW = { commentText: TEXT, quoteStart: 4, quoteEnd: 8 };
const MASKED = {
	commentText: NOTICE,
	verseText: "",
	commentHidden: true,
	quoteStart: undefined,
	quoteEnd: undefined,
};

const repo = new MongoDiscussionRepository();
const comments = new MongoCommentRepository();

let server: MongoMemoryServer;
let commentId: string;
let id: string;

beforeAll(async () => {
	server = await MongoMemoryServer.create();
	await mongoose.connect(server.getUri("hidden-comments"));
}, 120_000);

afterAll(async () => {
	await mongoose.disconnect();
	await server.stop();
});

beforeEach(async () => {
	await Promise.all([
		CommentModel.deleteMany({}),
		DiscussionModel.deleteMany({}),
	]);
	const comment = await CommentModel.create({
		verseId: new mongoose.Types.ObjectId(),
		username: "ana",
		bookReference: "Gn 1:1",
		text: TEXT,
		tags: [],
	});
	commentId = String(comment._id);
	const discussion = await repo.create({
		bookAbbrev: "gn",
		commentId,
		username: "bruno",
		verseReference: "Gn 1:1",
		verseText: "",
		title: "Sobre a nota",
		question: "O que acham?",
		...RAW,
	});
	id = discussion._id as string;
});

/** Every way a discussion is read to be shown. */
const reads = {
	findById: () => repo.findById(id),
	findByBookAbbrev: async () => (await repo.findByBookAbbrev("gn"))[0],
	findByBookAbbrevPaginated: async () =>
		(await repo.findByBookAbbrevPaginated("gn", 1, 5))[0],
	findManyByIds: async () => (await repo.findManyByIds([id]))[0],
	findAllPaginated: async () => (await repo.findAllPaginated(1, 5))[0],
	findByCommentId: async () => (await repo.findByCommentId(commentId))[0],
	update: () =>
		repo.update(id, { title: "Sobre a nota", question: "O que acham?" }),
	ownDataExport: async () =>
		(
			await new MongoUserDataExportQueries().discussionsByUsernames(["bruno"])
		)[0],
};

const stored = () => DiscussionModel.findById(id).orFail().lean().exec();

describe("a discussion about a hidden comment", () => {
	it.each(Object.entries(reads))(
		"%s shows the notice instead",
		async (_name, read) => {
			await comments.setHidden(commentId, true, "mod", "moderator");

			expect(await read()).toMatchObject(MASKED);
			expect(await stored()).toMatchObject(RAW);
		},
	);

	it("does the same when the author's account was disabled", async () => {
		await comments.hideAllByUsername("ana", "mod");

		expect(await repo.findById(id)).toMatchObject(MASKED);
	});

	it("shows the text again once the comment is shown again", async () => {
		await comments.setHidden(commentId, true, "mod", "moderator");
		await comments.setHidden(commentId, false, null, null);

		expect(await repo.findById(id)).toMatchObject(RAW);
	});

	it("keeps the stored text in the moderator backup", async () => {
		await comments.setHidden(commentId, true, "mod", "moderator");

		expect(await repo.findAll()).toEqual([expect.objectContaining(RAW)]);
	});

	it.each(Object.entries(reads))(
		"%s leaves a visible comment as it is",
		async (_name, read) => {
			expect(await read()).toMatchObject(RAW);
		},
	);
});

const removeAs = {
	"its author": () =>
		new DeleteCommentUseCase(comments).execute(commentId, "ana"),
	"a moderator": () =>
		new DeleteCommentUseCase(comments).execute(commentId, "mod", true),
};

describe("a discussion about a hidden comment that is then deleted", () => {
	it.each(Object.entries(removeAs))(
		"stays masked when %s deletes it",
		async (_who, remove) => {
			await comments.setHidden(commentId, true, "mod", "moderator");
			const before = (await stored()).updatedAt;

			await remove();

			expect(await CommentModel.countDocuments({})).toBe(0);
			for (const read of Object.values(reads).filter(
				(r) => r !== reads.update,
			)) {
				expect(await read()).toMatchObject(MASKED);
			}
			expect(await stored()).toMatchObject(RAW);
			// Nothing a reader sees changed, so the thread keeps its date.
			expect((await stored()).updatedAt).toEqual(before);
		},
	);

	it("stays masked when it was hidden with its author's account", async () => {
		await comments.hideAllByUsername("ana", "mod");

		await removeAs["a moderator"]();

		expect(await repo.findById(id)).toMatchObject(MASKED);
	});

	it("is still masked after a restore from the moderator backup", async () => {
		await comments.setHidden(commentId, true, "mod", "moderator");
		await removeAs["a moderator"]();
		const file = JSON.parse(JSON.stringify(await repo.findAll()));
		await DiscussionModel.deleteMany({});

		await new ImportDiscussionsUseCase({
			discussion: repo,
			user: {
				findAll: () => Promise.resolve([]),
			} as unknown as IUserRepository,
		}).execute(BackupDiscussionsSchema.parse(file).discussions);

		expect(await repo.findById(id)).toMatchObject(MASKED);
		expect(await stored()).toMatchObject(RAW);
	});

	it("keeps its copy when the comment was visible", async () => {
		await removeAs["its author"]();

		expect(await repo.findById(id)).toMatchObject(RAW);
	});
});

// Threads from before discussions were linked to a comment: the "Contribuir"
// button put its text in `verseText`, and the form had a field for it too.
describe.each(["verseText", "commentText"] as const)(
	"an unlinked discussion holding a comment's text in %s",
	(field) => {
		const OTHER = "Outro trecho inventado.";
		const copy = { verseText: "", commentText: "", [field]: TEXT };
		let unlinked: string;

		beforeEach(async () => {
			const thread = {
				bookAbbrev: "gn",
				username: "bruno",
				verseReference: "ana Gn 1:1",
				question: "O que acham?",
			};
			unlinked = (await repo.create({ ...thread, ...copy }))._id as string;
			await repo.create({ ...thread, verseText: OTHER, commentText: "" });
		});

		const read = () => repo.findById(unlinked);
		const others = async () =>
			(await repo.findByBookAbbrev("gn")).filter((d) => d.verseText === OTHER);

		it("shows the notice while that comment is hidden, and only then", async () => {
			expect(await read()).toMatchObject(copy);

			await comments.setHidden(commentId, true, "mod", "moderator");
			expect(await read()).toMatchObject(MASKED);
			expect(await others()).toHaveLength(1);
			expect(await DiscussionModel.findById(unlinked).lean()).toMatchObject(
				copy,
			);

			await comments.setHidden(commentId, false, null, null);
			expect(await read()).toMatchObject(copy);
		});

		it("stays masked once the hidden comment is deleted", async () => {
			await comments.setHidden(commentId, true, "mod", "moderator");

			await removeAs["a moderator"]();

			expect(await read()).toMatchObject(MASKED);
			expect(await others()).toHaveLength(1);
		});
	},
);

describe("public lists of comments", () => {
	beforeEach(async () => {
		await CommentModel.create({
			verseId: new mongoose.Types.ObjectId(),
			username: "bia",
			bookReference: "Gn 1:2",
			text: "Outra nota inventada, comprida o bastante para ser destaque.",
			tags: [],
		});
		await CommentModel.updateOne(
			{ _id: commentId },
			{ text: `${TEXT} ${"E segue adiante. ".repeat(3)}` },
		);
		await comments.setHidden(commentId, true, "mod", "moderator");
	});

	it("leaves a hidden comment out of the list of all comments", async () => {
		const list = await comments.findAllPaginated(1, 5);

		expect(list.map((c) => c.username)).toEqual(["bia"]);
	});

	it("never features a hidden comment on the landing page", async () => {
		for (let day = 0; day < 4; day++) {
			expect((await comments.findDailyFeatured(day))?.username).toBe("bia");
		}
	});
});
