import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	makeCommunityRepo,
	makeMembershipRepo,
} from "@/application/use-cases/__fakes__/communityRepos";

const mocks = vi.hoisted(() => ({
	auth: vi.fn(),
	communities: {} as unknown,
	memberships: {} as unknown,
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }));
vi.mock("@/infrastructure/repositories/MongoCommunityRepository", () => ({
	MongoCommunityRepository: vi.fn(function repo() {
		return mocks.communities;
	}),
}));
vi.mock(
	"@/infrastructure/repositories/MongoCommunityMembershipRepository",
	() => ({
		MongoCommunityMembershipRepository: vi.fn(function repo() {
			return mocks.memberships;
		}),
	}),
);
vi.mock("@/infrastructure/repositories/MongoUserRepository", () => ({
	MongoUserRepository: class {
		// skipcq: JS-0105
		findManyByIds = (ids: string[]) =>
			Promise.resolve(
				ids.map((id) => ({ _id: id, username: id.replace("u-", "") })),
			);
	},
}));

const { GET } = await import("./route");

const get = (slug = "Alpha") =>
	GET(new Request("http://localhost/api/communities/alpha/members"), {
		params: Promise.resolve({ slug }),
	});

const signIn = (id: string, moderator = false) =>
	mocks.auth.mockResolvedValue({ user: { id, moderator } });

beforeEach(async () => {
	const communities = makeCommunityRepo();
	const memberships = makeMembershipRepo();
	mocks.communities = communities;
	mocks.memberships = memberships;
	mocks.auth.mockResolvedValue(null);
	const created = await communities.create({
		slug: "alpha",
		name: "Alpha",
		description: "",
		createdBy: "u-marta",
	});
	const communityId = created._id ?? "";
	await memberships.seedCreator("u-marta", communityId);
	await memberships.createRequest("u-noemi", communityId);
	await memberships.setStatus("u-noemi", communityId, "approved");
	await memberships.createRequest("u-lia", communityId);
});

describe("GET /api/communities/[slug]/members", () => {
	const refused = async (res: Response, status: number) => {
		expect(res.status).toBe(status);
		expect(await res.text()).not.toMatch(/marta|noemi/);
	};

	// A disabled or deleting account has no session, so it is signed out too.
	it("answers 401 when nobody is signed in", async () => {
		await refused(await get(), 401);
	});

	it("answers 404 for a community that does not exist", async () => {
		signIn("u-noemi");
		await refused(await get("ghost"), 404);
	});

	it.each([
		["a reader who is not a member", "u-davi"],
		["someone waiting for approval", "u-lia"],
	])("answers 403 to %s", async (_who, id) => {
		signIn(id);
		await refused(await get(), 403);
	});

	it.each([
		["a member", "u-noemi", false],
		["the creator", "u-marta", false],
		["a site moderator who is not a member", "u-rute", true],
	])("gives the list to %s, uncached", async (_who, id, moderator) => {
		signIn(id, moderator);

		const res = await get();

		expect(res.status).toBe(200);
		expect(res.headers.get("cache-control")).toBe("private, no-store");
		const { members } = await res.json();
		const names = members.map((row: { username: string }) => row.username);
		expect(names).toEqual(["marta", "noemi"]);
	});
});
