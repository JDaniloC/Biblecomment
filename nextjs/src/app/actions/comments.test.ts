import { beforeEach, describe, expect, it, vi } from "vitest";
import { COMMENT_TOO_LONG_MESSAGE } from "@/lib/comment-sources";

const mocks = vi.hoisted(() => ({
	revalidateTag: vi.fn(),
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

vi.mock("next/cache", () => ({
	revalidatePath: vi.fn(),
	revalidateTag: mocks.revalidateTag,
}));
vi.mock("@/lib/auth", () => ({
	auth: vi.fn().mockResolvedValue({ user: { id: "u1", username: "alice" } }),
}));
vi.mock("@/lib/logger", () => ({ logger: { error: mocks.logError } }));
vi.mock("./_badge-evaluator", () => ({ evaluateBadges: mocks.evaluateBadges }));
vi.mock("@/infrastructure/repositories/MongoCommentRepository", () => ({
	MongoCommentRepository: class {
		create = mocks.create;
		update = mocks.update;
		findById = vi.fn(() => Promise.resolve({ _id: "c1", username: "alice" }));
	},
}));
vi.mock("@/infrastructure/repositories/MongoCommentLikeRepository", () => ({
	MongoCommentLikeRepository: class {
		countByComment = vi.fn(() => Promise.resolve(new Map()));
		whichLiked = vi.fn(() => Promise.resolve(new Set()));
	},
}));
vi.mock("@/infrastructure/repositories/MongoCommentReportRepository", () => ({
	MongoCommentReportRepository: vi.fn(),
}));
vi.mock("@/infrastructure/repositories/MongoVerseRepository", () => ({
	MongoVerseRepository: class {
		findByAbbrevChapterVerse = vi.fn(() => Promise.resolve(VERSE));
		findById = vi.fn(() => Promise.resolve(VERSE));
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
vi.mock("@/infrastructure/repositories/MongoNotificationRepository", () => ({
	MongoNotificationRepository: vi.fn(),
}));
vi.mock("@/infrastructure/repositories/MongoCommunityRepository", () => ({
	MongoCommunityRepository: vi.fn(),
}));
vi.mock(
	"@/infrastructure/repositories/MongoCommunityMembershipRepository",
	() => ({
		MongoCommunityMembershipRepository: vi.fn(),
	}),
);

const { createCommentAction, updateCommentAction } = await import("./comments");

const OVER = `${"a".repeat(1001)}[Fonte: Obra Inventada]`;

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

describe("the citations of other verses", () => {
	it.each([
		["create", () => createCommentAction("gn/1/1", { text: "Veja Gn 1:2." })],
		["update", () => updateCommentAction("c1", { text: "Veja Gn 1:3." })],
	])("are looked up again after %s", async (_label, act) => {
		mocks.update.mockResolvedValue({ _id: "c1" });

		expect(await act()).toMatchObject({ ok: true });
		expect(mocks.revalidateTag).toHaveBeenCalledWith("citations");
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
