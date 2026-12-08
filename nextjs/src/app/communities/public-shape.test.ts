/**
 * Every public answer about a community, from the API or as the props a page
 * sends to the browser, carries the same fields and not the creator's account.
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
		findByEmail = () =>
			Promise.resolve({ _id: "u-marta", emailVerifiedAt: new Date() });
		// skipcq: JS-0105
		findById = () =>
			Promise.resolve({
				_id: "u-marta",
				email: "marta@x.test",
				username: "marta",
			});
		// skipcq: JS-0105
		findManyByIds = () => Promise.resolve([]);
	},
}));
vi.mock("@/infrastructure/repositories/MongoCommentRepository", () => ({
	MongoCommentRepository: vi.fn(),
}));
vi.mock("@/application/use-cases/CommentUseCases", () => ({
	ListCommunityCommentsUseCase: class {
		// skipcq: JS-0105
		execute = () => Promise.resolve({ items: [], total: 0 });
	},
}));
vi.mock("./CommunitiesClient", () => ({ default: vi.fn() }));
vi.mock("./[slug]/CommunityDetailClient", () => ({ default: vi.fn() }));

const listRoute = await import("@/app/api/communities/route");
const detailRoute = await import("@/app/api/communities/[slug]/route");
const { default: ListPage } = await import("./page");
const { default: DetailPage } = await import("./[slug]/page");

const PUBLIC_FIELDS = [
	"_id",
	"createdAt",
	"description",
	"followerCount",
	"memberCount",
	"name",
	"slug",
];

const fields = (community: object) =>
	Object.entries(community)
		.filter(([, value]) => value !== undefined)
		.map(([key]) => key)
		.sort();

const params = { params: Promise.resolve({ slug: "alpha" }) };

beforeEach(async () => {
	const communities = makeCommunityRepo();
	mocks.communities = communities;
	mocks.memberships = makeMembershipRepo();
	mocks.follows = makeFollowRepo();
	mocks.auth.mockResolvedValue(null);
	await communities.create({
		slug: "alpha",
		name: "Alpha",
		description: "Grupo inventado.",
		createdBy: "u-marta",
	});
});

describe("a community as the public receives it", () => {
	it("GET /api/communities", async () => {
		const res = await listRoute.GET(
			new Request("http://localhost/api/communities"),
		);
		const body = await res.json();

		expect(body.total).toBe(1);
		expect(fields(body.items[0])).toEqual(PUBLIC_FIELDS);
	});

	it("GET /api/communities/[slug]", async () => {
		const res = await detailRoute.GET(
			new Request("http://localhost/api/communities/alpha"),
			params,
		);

		expect(fields((await res.json()).community)).toEqual(PUBLIC_FIELDS);
	});

	const signInCreator = () =>
		mocks.auth.mockResolvedValue({
			user: { id: "u-marta", email: "marta@x.test" },
		});

	it("PATCH /api/communities/[slug]", async () => {
		signInCreator();

		const res = await detailRoute.PATCH(
			new Request("http://localhost/api/communities/alpha", {
				method: "PATCH",
				body: JSON.stringify({ name: "Alpha nova", description: "Outra." }),
			}),
			params,
		);

		expect(fields((await res.json()).community)).toEqual(PUBLIC_FIELDS);
	});

	it("POST /api/communities", async () => {
		signInCreator();

		const res = await listRoute.POST(
			new Request("http://localhost/api/communities", {
				method: "POST",
				body: JSON.stringify({ slug: "beta", name: "Beta" }),
			}),
		);

		expect(res.status).toBe(201);
		const { community } = await res.json();
		expect(community.slug).toBe("beta");
		expect(community).not.toHaveProperty("createdBy");
	});

	it("the props of the list page", async () => {
		const page = await ListPage();

		expect(fields(page.props.initialItems[0])).toEqual(PUBLIC_FIELDS);
	});

	it("the props of the community page", async () => {
		const page = await DetailPage(params);

		expect(fields(page.props.community)).toEqual(PUBLIC_FIELDS);
	});
});
