import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	auth: vi.fn(),
	execute: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/application/use-cases/CommunityUseCases", () => ({
	RequestJoinCommunityUseCase: class {
		execute = mocks.execute;
	},
}));
vi.mock("@/infrastructure/repositories/MongoUserRepository", () => ({
	MongoUserRepository: class {
		// skipcq: JS-0105
		findById = () =>
			Promise.resolve({ _id: "u1", email: "bob@x.test", username: "bob" });
	},
}));
vi.mock("@/infrastructure/repositories/MongoCommunityRepository", () => ({
	MongoCommunityRepository: vi.fn(),
}));
vi.mock(
	"@/infrastructure/repositories/MongoCommunityMembershipRepository",
	() => ({ MongoCommunityMembershipRepository: vi.fn() }),
);
vi.mock("@/infrastructure/repositories/MongoNotificationRepository", () => ({
	MongoNotificationRepository: vi.fn(),
}));

const { POST } = await import("./route");

const post = () =>
	POST(new Request("http://localhost/api/communities/Alpha/join"), {
		params: Promise.resolve({ slug: "Alpha" }),
	});

beforeEach(() => {
	vi.clearAllMocks();
	mocks.auth.mockResolvedValue({ user: { id: "u1", email: "bob@x.test" } });
});

describe("POST /api/communities/[slug]/join", () => {
	it.each(["pending", "approved"])(
		"answers where the person stands: %s",
		async (status) => {
			mocks.execute.mockResolvedValue({ status });

			const res = await post();

			expect(res.status).toBe(200);
			expect(await res.json()).toEqual({ status });
			expect(mocks.execute).toHaveBeenCalledWith({
				slug: "alpha",
				userId: "u1",
			});
		},
	);
});
