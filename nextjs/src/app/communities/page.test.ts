/**
 * What the list of groups receives, from the page and from the API: when each
 * group last had a comment, and the viewer's own groups on the page.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	makeCommunityRepo,
	makeFollowRepo,
	makeMembershipRepo,
} from "@/application/use-cases/__fakes__/communityRepos";

const mocks = vi.hoisted(() => ({
	auth: vi.fn(),
	communities: {} as unknown,
	memberships: {} as unknown,
	follows: {} as unknown,
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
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
vi.mock("@/infrastructure/repositories/MongoCommunityFollowRepository", () => ({
	MongoCommunityFollowRepository: vi.fn(function repo() {
		return mocks.follows;
	}),
}));
vi.mock("@/infrastructure/repositories/MongoUserRepository", () => ({
	MongoUserRepository: class {
		// skipcq: JS-0105
		findByEmail = (email: string) =>
			Promise.resolve({ _id: `u-${email.split("@")[0]}` });
		// skipcq: JS-0105
		findManyByIds = (ids: string[]) =>
			Promise.resolve(
				ids.map((id) => ({ _id: id, username: id.replace("u-", "") })),
			);
	},
}));
vi.mock("@/infrastructure/repositories/MongoCommentRepository", () => ({
	MongoCommentRepository: class {
		// skipcq: JS-0105
		lastCreatedAtByUsernames = () =>
			Promise.resolve({ marta: "2026-11-30T12:00:00.000Z" });
	},
}));
vi.mock("./CommunitiesClient", () => ({ default: vi.fn() }));

const { default: ListPage } = await import("./page");
const listRoute = await import("@/app/api/communities/route");

const signIn = (name: string) =>
	mocks.auth.mockResolvedValue({
		user: { id: `u-${name}`, email: `${name}@x.test`, username: name },
	});

beforeEach(async () => {
	const communities = makeCommunityRepo();
	const memberships = makeMembershipRepo();
	const follows = makeFollowRepo();
	mocks.communities = communities;
	mocks.memberships = memberships;
	mocks.follows = follows;
	mocks.auth.mockResolvedValue(null);
	const ids: Record<string, string> = {};
	for (const slug of ["vigias", "jovens"]) {
		const created = await communities.create({
			slug,
			name: slug,
			description: "",
			createdBy: "u-marta",
		});
		ids[slug] = created._id ?? "";
	}
	await memberships.seedCreator("u-marta", ids.vigias);
	await memberships.createRequest("u-lia", ids.jovens);
	await follows.follow("u-davi", ids.vigias);
});

describe("the list of groups", () => {
	it("says when each group last had a comment, if it had one", async () => {
		const { initialItems } = (await ListPage()).props;
		const res = await listRoute.GET(
			new Request("http://localhost/api/communities"),
		);

		for (const items of [initialItems, (await res.json()).items]) {
			expect(items[0].lastCommentAt).toBe("2026-11-30T12:00:00.000Z");
			expect(items[1]).not.toHaveProperty("lastCommentAt");
		}
	});

	it("brings no groups of their own to a visitor", async () => {
		expect((await ListPage()).props.myGroups).toEqual([]);
	});

	it.each([
		["davi", "vigias", true, "none"],
		["lia", "jovens", false, "pending"],
	])("brings the groups of %s", async (name, slug, following, status) => {
		signIn(name);

		const { myGroups } = (await ListPage()).props;

		expect(myGroups).toHaveLength(1);
		expect(myGroups[0]).toMatchObject({ slug, following, status });
		expect(myGroups[0]).not.toHaveProperty("createdBy");
	});
});
