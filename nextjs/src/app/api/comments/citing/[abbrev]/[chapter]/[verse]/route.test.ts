import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ execute: vi.fn() }));

vi.mock("@/application/use-cases/GetVerseCitationsUseCase", () => ({
	GetVerseCitationsUseCase: class {
		execute = mocks.execute;
	},
}));
vi.mock("@/infrastructure/repositories/MongoCitationRepository", () => ({
	MongoCitationRepository: vi.fn(),
}));
vi.mock("@/infrastructure/repositories/MongoCommentRepository", () => ({
	MongoCommentRepository: vi.fn(),
}));
vi.mock("@/infrastructure/repositories/MongoVerseRepository", () => ({
	MongoVerseRepository: vi.fn(),
}));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));

const { GET } = await import("./route");

const get = (abbrev: string, chapter: string, verse: string) =>
	GET(new Request("http://localhost/api/comments/citing"), {
		params: Promise.resolve({ abbrev, chapter, verse }),
	});

beforeEach(() => {
	vi.clearAllMocks();
	mocks.execute.mockResolvedValue([{ commentId: "c1" }]);
});

describe("GET /api/comments/citing/[abbrev]/[chapter]/[verse]", () => {
	it("answers anyone with the citations of the verse", async () => {
		const res = await get("GN", "1", "2");

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ citations: [{ commentId: "c1" }] });
		expect(mocks.execute).toHaveBeenCalledWith("gn", 1, 2);
	});

	it.each([
		["x", "2"],
		["1", "x"],
	])("refuses chapter %s, verse %s", async (chapter, verse) => {
		expect((await get("gn", chapter, verse)).status).toBe(400);
		expect(mocks.execute).not.toHaveBeenCalled();
	});

	it("answers 500 when the lookup fails", async () => {
		mocks.execute.mockRejectedValue(new Error("database down"));

		expect((await get("gn", "1", "2")).status).toBe(500);
	});
});
