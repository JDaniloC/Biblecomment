import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	logError: vi.fn(),
	write: vi.fn(),
	findComment: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({
	auth: vi.fn().mockResolvedValue({ user: { id: "u1", username: "alice" } }),
}));
vi.mock("@/lib/logger", () => ({ logger: { error: mocks.logError } }));
vi.mock("./_badge-evaluator", () => ({ evaluateBadges: vi.fn() }));
vi.mock("@/infrastructure/repositories/MongoDiscussionRepository", () => ({
	MongoDiscussionRepository: class {
		create = mocks.write;
		update = mocks.write;
		findById = vi.fn(() =>
			Promise.resolve({ _id: "d1", username: "alice", bookAbbrev: "gn" }),
		);
		incrementAnswersCount = vi.fn(() => Promise.resolve());
	},
}));
vi.mock(
	"@/infrastructure/repositories/MongoDiscussionAnswerRepository",
	() => ({
		MongoDiscussionAnswerRepository: class {
			add = mocks.write;
			update = mocks.write;
			findById = vi.fn(() =>
				Promise.resolve({ _id: "a1", discussionId: "d1", userId: "u1" }),
			);
			findByDiscussion = vi.fn(() => Promise.resolve([]));
		},
	}),
);
vi.mock("@/infrastructure/repositories/MongoCommentRepository", () => ({
	MongoCommentRepository: class {
		findById = mocks.findComment;
	},
}));
vi.mock("@/infrastructure/repositories/MongoUserRepository", () => ({
	MongoUserRepository: class {
		findByUsername = vi.fn(() =>
			Promise.resolve({ username: "alice", emailVerifiedAt: new Date() }),
		);
		findByUsernames = vi.fn(() => Promise.resolve([]));
	},
}));
vi.mock("@/infrastructure/repositories/MongoDiscussionLikeRepository", () => ({
	MongoDiscussionLikeRepository: vi.fn(),
}));
vi.mock("@/infrastructure/repositories/MongoNotificationRepository", () => ({
	MongoNotificationRepository: vi.fn(),
}));

const actions = await import("./discussions");

// A server action receives whatever JSON the request carries.
type AnyAction = (...args: unknown[]) => Promise<unknown>;
const create = actions.createDiscussionAction as AnyAction;
const edit = actions.updateDiscussionAction as AnyAction;
const answer = actions.addAnswerAction as AnyAction;
const editAnswer = actions.updateAnswerAction as AnyAction;

const DRAFT = { commentId: "c1", title: "Título", body: "Corpo" };

beforeEach(() => {
	vi.clearAllMocks();
	mocks.findComment.mockResolvedValue({
		_id: "c1",
		text: "Nota.",
		bookReference: "Gn 1:1",
	});
});

describe("discussion actions and what they are sent", () => {
	it.each([
		["no draft", () => create("gn", null)],
		["a number as book", () => create(12, DRAFT)],
		[
			"an object as comment",
			() => create("gn", { ...DRAFT, commentId: { a: 1 } }),
		],
		["a number as title", () => create("gn", { ...DRAFT, title: 12 })],
		["a list as body", () => create("gn", { ...DRAFT, body: ["a"] })],
		["a long title", () => create("gn", { ...DRAFT, title: "a".repeat(141) })],
		["a long body", () => create("gn", { ...DRAFT, body: "a".repeat(1001) })],
		["no draft on edit", () => edit("gn", "d1")],
		[
			"a number as edited title",
			() => edit("gn", "d1", { title: 12, body: "b" }),
		],
		[
			"a long edited body",
			() => edit("gn", "d1", { title: "t", body: "a".repeat(1001) }),
		],
		["a number as discussion", () => edit("gn", 12, { title: "t", body: "b" })],
		["a number as answer", () => answer("gn", "d1", 12)],
		["a long answer", () => answer("gn", "d1", "a".repeat(1001))],
		["an object as discussion", () => answer("gn", { a: 1 }, "Resposta")],
		["a number as edited answer", () => editAnswer("gn", "d1", "a1", 12)],
		[
			"a long edited answer",
			() => editAnswer("gn", "d1", "a1", "a".repeat(1001)),
		],
		["a number as answer id", () => editAnswer("gn", "d1", 12, "Resposta")],
	])(
		"answers %s with a message, without logging an error",
		async (_label, act) => {
			expect(await act()).toEqual({
				ok: false,
				error: expect.stringMatching(/\S/),
			});
			expect(mocks.logError).not.toHaveBeenCalled();
			expect(mocks.write).not.toHaveBeenCalled();
		},
	);

	it("treats a hidden comment as not found", async () => {
		mocks.findComment.mockResolvedValue({
			_id: "c1",
			text: "Nota.",
			hiddenAt: new Date(),
		});

		expect(await create("gn", DRAFT)).toEqual({ ok: false, error: "NotFound" });
		expect(mocks.logError).not.toHaveBeenCalled();
		expect(mocks.write).not.toHaveBeenCalled();
	});
});
