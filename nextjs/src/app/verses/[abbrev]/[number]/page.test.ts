import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	findVerses: vi.fn(),
	notFound: vi.fn(() => {
		throw new Error("not found");
	}),
}));

vi.mock("next/navigation", () => ({
	notFound: mocks.notFound,
	redirect: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(() => Promise.resolve(null)) }));
vi.mock("@/infrastructure/repositories/MongoBookRepository", () => ({
	MongoBookRepository: class {
		// skipcq: JS-0105
		findByAbbrev = () => Promise.resolve({ abbrev: "gn", name: "Gênesis" });
	},
}));
vi.mock("@/infrastructure/repositories/MongoVerseRepository", () => ({
	MongoVerseRepository: class {
		findByAbbrevAndChapter = mocks.findVerses;
	},
}));
vi.mock("@/infrastructure/repositories/MongoCommentRepository", () => ({
	MongoCommentRepository: class {
		// skipcq: JS-0105
		countsForChapter = () => Promise.resolve({ countMap: {}, titleCount: 0 });
	},
}));
vi.mock("@/infrastructure/repositories/MongoUserChapterReadRepository", () => ({
	MongoUserChapterReadRepository: vi.fn(),
}));
vi.mock("@/app/chapter/[abbrev]/[chapter]/ChapterClient", () => ({
	default: vi.fn(),
}));

const { default: VersesPage, generateMetadata } = await import("./page");

const at = (number: string) => ({
	params: Promise.resolve({ abbrev: "gn", number }),
	searchParams: Promise.resolve({}),
});

beforeEach(() => {
	vi.clearAllMocks();
	mocks.findVerses.mockResolvedValue([]);
});

describe("/verses/[abbrev]/[number]", () => {
	it.each(["gn", "0", "-1", "1abc", "1.5", "201"])(
		"is not found for chapter %s",
		async (number) => {
			await expect(VersesPage(at(number))).rejects.toThrow("not found");
			expect(mocks.findVerses).not.toHaveBeenCalled();
			expect(await generateMetadata(at(number))).toEqual({
				title: "Capítulo inválido",
			});
		},
	);

	it("reads the verses of chapter 1", async () => {
		await VersesPage(at("1"));

		expect(mocks.findVerses).toHaveBeenCalledWith("gn", 1);
		expect(mocks.notFound).not.toHaveBeenCalled();
	});
});
