// The shared-link page and its preview image, for a visible and a hidden comment.
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ findById: vi.fn() }));

// `cache` exists only in React's server build.
vi.mock("react", async (original) => ({
	...(await original<typeof import("react")>()),
	cache: <T>(fn: T) => fn,
}));

vi.mock("@/infrastructure/repositories/MongoCommentRepository", () => ({
	MongoCommentRepository: class {
		findById = mocks.findById;
	},
}));
vi.mock("@/infrastructure/repositories/MongoVerseRepository", () => ({
	MongoVerseRepository: class {
		findById = vi.fn(() =>
			Promise.resolve({ abbrev: "gn", chapter: 1, verseNumber: 1 }),
		);
	},
}));

const page = await import("./[id]/page");
const image = await import("../api/og/comment/[id]/route");

const TEXT = "Uma nota inventada sobre a paciência.";
const COMMENT = {
	_id: "c1",
	verseId: "v1",
	username: "ana",
	bookReference: "Gn 1:1",
	text: TEXT,
	tags: [],
};
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
	mocks.findById.mockResolvedValue(COMMENT);
});

describe("a shared comment", () => {
	it("previews its text", async () => {
		expect(await page.generateMetadata(params)).toMatchObject({
			description: TEXT,
		});
	});

	describe("once hidden by moderation", () => {
		beforeEach(() => {
			mocks.findById.mockResolvedValue({ ...COMMENT, hiddenAt: new Date() });
		});

		it("has a preview that says nothing of it", async () => {
			const preview = JSON.stringify(await page.generateMetadata(params));

			expect(preview).not.toContain(TEXT);
			expect(preview).not.toContain("ana");
		});

		it("has no page", async () => {
			await expect(page.default(params)).rejects.toThrow(/404|NOT_FOUND/);
		});

		it("has no image", async () => {
			const res = await image.GET(
				new Request("http://localhost/api/og/comment/c1"),
				params,
			);

			expect(res.status).toBe(404);
		});
	});
});
