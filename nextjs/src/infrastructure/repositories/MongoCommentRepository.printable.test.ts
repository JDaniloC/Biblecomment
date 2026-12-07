// What the print page may show. Real queries against a database are covered by
// cypress/e2e/chapter-print.cy.ts.
import mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	findComments: vi.fn(),
	sortComments: vi.fn(),
	findUsers: vi.fn(),
}));

vi.mock("@/infrastructure/database/connection", () => ({
	connectToDatabase: vi.fn(() => Promise.resolve()),
}));
vi.mock("@/infrastructure/database/models/CommentModel", () => ({
	CommentModel: { find: mocks.findComments },
}));
vi.mock("@/infrastructure/database/models/UserModel", () => ({
	UserModel: { find: mocks.findUsers },
}));
vi.mock("@/infrastructure/database/models/VerseModel", () => ({
	VerseModel: {},
}));

import { MongoCommentRepository } from "./MongoCommentRepository";

const VERSE_ID = "65a1b2c3d4e5f60718293a4b";

const doc = (username: string) => ({
	_id: `comment-of-${username}`,
	verseId: VERSE_ID,
	username,
	onTitle: false,
	bookReference: "Gn 1:1",
	text: "Nota de teste.",
	tags: [],
});

const authors = async () =>
	(await new MongoCommentRepository().findPrintableByVerseIds([VERSE_ID])).map(
		(comment) => comment.username,
	);

describe("MongoCommentRepository.findPrintableByVerseIds", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.findComments.mockReturnValue({ sort: mocks.sortComments });
		mocks.sortComments.mockResolvedValue([
			doc("alice"),
			doc("carol"),
			doc("alice"),
		]);
		mocks.findUsers.mockResolvedValue([]);
	});

	it("asks only for visible comments, newest first", async () => {
		await authors();

		expect(mocks.findComments).toHaveBeenCalledWith({
			verseId: { $in: [new mongoose.Types.ObjectId(VERSE_ID)] },
			hiddenAt: null,
		});
		expect(mocks.sortComments).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
	});

	// A moderator can show again one comment of a disabled account.
	it("drops every comment of a disabled account, with one user query", async () => {
		mocks.findUsers.mockResolvedValue([{ username: "carol" }]);

		expect(await authors()).toEqual(["alice", "alice"]);
		expect(mocks.findUsers).toHaveBeenCalledTimes(1);
		expect(mocks.findUsers).toHaveBeenCalledWith(
			{
				$or: [
					{ username: { $in: ["alice", "carol"] } },
					{ renameFrom: { $in: ["alice", "carol"] } },
				],
				disabledAt: { $ne: null },
			},
			{ username: 1, renameFrom: 1 },
		);
	});

	// A rename that stopped halfway can leave comments under the old name.
	it("drops what a disabled account left under its previous name", async () => {
		mocks.findUsers.mockResolvedValue([
			{ username: "carolina", renameFrom: "carol" },
		]);

		expect(await authors()).toEqual(["alice", "alice"]);
	});

	it("keeps authors who are not disabled, account or no account", async () => {
		mocks.sortComments.mockResolvedValue([doc("[usuário removido]")]);

		expect(await authors()).toEqual(["[usuário removido]"]);
	});

	it.each([[[]], [["not-an-object-id"]]])(
		"queries nothing for %o",
		async (verseIds) => {
			const found = await new MongoCommentRepository().findPrintableByVerseIds(
				verseIds,
			);

			expect(found).toEqual([]);
			expect(mocks.findComments).not.toHaveBeenCalled();
		},
	);
});
