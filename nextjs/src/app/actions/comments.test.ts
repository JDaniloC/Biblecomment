import { beforeEach, describe, expect, it, vi } from "vitest";
import { COMMENT_TOO_LONG_MESSAGE } from "@/lib/comment-sources";

const mocks = vi.hoisted(() => ({
	logError: vi.fn(),
	evaluateBadges: vi.fn(),
	create: vi.fn(),
	update: vi.fn(),
}));

const VERSE = {
	_id: "v1",
	abbrev: "gn",
	chapter: 1,
	verseNumber: 1,
	reference: "Gn 1:1",
};

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({
	auth: vi.fn().mockResolvedValue({ user: { id: "u1", username: "alice" } }),
}));
vi.mock("@/lib/logger", () => ({ logger: { error: mocks.logError } }));
vi.mock("./_badge-evaluator", () => ({ evaluateBadges: mocks.evaluateBadges }));
vi.mock("@/infrastructure/repositories/MongoCommentRepository", () => ({
	MongoCommentRepository: class {
		create = mocks.create;
		update = mocks.update;
		findById = async () => ({ _id: "c1", username: "alice" });
	},
}));
vi.mock("@/infrastructure/repositories/MongoCommentLikeRepository", () => ({
	MongoCommentLikeRepository: class {
		countByComment = async () => new Map();
		whichLiked = async () => new Set();
	},
}));
vi.mock("@/infrastructure/repositories/MongoCommentReportRepository", () => ({
	MongoCommentReportRepository: class {},
}));
vi.mock("@/infrastructure/repositories/MongoVerseRepository", () => ({
	MongoVerseRepository: class {
		findByAbbrevChapterVerse = async () => VERSE;
		findById = async () => VERSE;
	},
}));
vi.mock("@/infrastructure/repositories/MongoUserRepository", () => ({
	MongoUserRepository: class {
		findByUsername = async () => ({
			username: "alice",
			emailVerifiedAt: new Date(),
		});
		findByUsernames = async () => [];
	},
}));
vi.mock("@/infrastructure/repositories/MongoNotificationRepository", () => ({
	MongoNotificationRepository: class {},
}));
vi.mock("@/infrastructure/repositories/MongoCommunityRepository", () => ({
	MongoCommunityRepository: class {},
}));
vi.mock(
	"@/infrastructure/repositories/MongoCommunityMembershipRepository",
	() => ({
		MongoCommunityMembershipRepository: class {},
	}),
);

const { createCommentAction, updateCommentAction } = await import("./comments");

const OVER = "a".repeat(1001) + "[Fonte: Obra Inventada]";

beforeEach(() => {
	vi.clearAllMocks();
	mocks.create.mockResolvedValue({ _id: "c1" });
});

describe("comment actions and the length limit", () => {
	it.each([
		["create", () => createCommentAction("gn/1/1", { text: OVER })],
		["update", () => updateCommentAction("c1", { text: OVER })],
	])("%s answers with the reason, and logs no error", async (_label, act) => {
		expect(await act()).toEqual({ ok: false, error: COMMENT_TOO_LONG_MESSAGE });
		expect(mocks.logError).not.toHaveBeenCalled();
		expect(mocks.create).not.toHaveBeenCalled();
		expect(mocks.update).not.toHaveBeenCalled();
	});
});

describe("the mention badge", () => {
	const mentionHint = async (text: string) => {
		await createCommentAction("gn/1/1", { text });
		return mocks.evaluateBadges.mock.calls[0][0].hints.hasMentioned;
	};

	it("counts a name written in the comment", async () => {
		expect(await mentionHint("Obrigado, @bob.")).toBe(true);
	});

	it("does not count a channel written in a source", async () => {
		expect(
			await mentionHint("Vi isto.\n[Fonte: Vídeo inventado, @canalinventado]"),
		).toBeUndefined();
	});
});
