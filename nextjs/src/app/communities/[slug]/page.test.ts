/**
 * What the community page sends to the browser: the creator's name only to who
 * may see the people of the community, and where the viewer really stands.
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
	MongoCommentRepository: vi.fn(),
}));
vi.mock("@/application/use-cases/CommentUseCases", () => ({
	ListCommunityCommentsUseCase: class {
		// skipcq: JS-0105
		execute = () =>
			Promise.resolve({
				items: [
					{
						_id: "n1",
						text: "Nota inventada.",
						username: "noemi",
						bookReference: "Gn 1:1",
						tags: [],
						onTitle: true,
					},
				],
				total: 1,
			});
	},
}));
vi.mock("./CommunityDetailClient", () => ({ default: vi.fn() }));

const { default: DetailPage } = await import("./page");
const notesRoute = await import("@/app/api/communities/[slug]/comments/route");

const render = async () =>
	(await DetailPage({ params: Promise.resolve({ slug: "Alpha" }) })).props;

const signIn = (name: string, moderator = false) =>
	mocks.auth.mockResolvedValue({
		user: {
			id: `u-${name}`,
			email: `${name}@x.test`,
			username: name,
			moderator,
		},
	});

beforeEach(async () => {
	const communities = makeCommunityRepo();
	const memberships = makeMembershipRepo();
	mocks.communities = communities;
	const follows = makeFollowRepo();
	mocks.memberships = memberships;
	mocks.follows = follows;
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
	await follows.follow("u-lia", communityId);
});

describe("the community page", () => {
	it("names the authors of the notes to everyone", async () => {
		const props = await render();

		expect(props.initialComments[0].username).toBe("noemi");
	});

	it("tells a comment about the whole chapter apart", async () => {
		const res = await notesRoute.GET(
			new Request("http://localhost/api/communities/alpha/comments"),
			{ params: Promise.resolve({ slug: "alpha" }) },
		);

		expect((await render()).initialComments[0].onTitle).toBe(true);
		expect((await res.json()).items[0].onTitle).toBe(true);
	});

	it("keeps the creator's name from a visitor", async () => {
		const props = await render();

		expect(props.creatorUsername).toBeUndefined();
		expect(props.initialStatus).toBe("none");
	});

	it.each([
		["davi", "none"],
		["lia", "pending"],
	])("keeps the creator's name from %s (%s)", async (name, status) => {
		signIn(name);

		const props = await render();

		expect(props.creatorUsername).toBeUndefined();
		expect(props.initialStatus).toBe(status);
	});

	it.each([
		["noemi", "approved", false],
		["rute", "none", true],
	])("names the creator to %s (%s)", async (name, status, moderator) => {
		signIn(name, moderator);

		const props = await render();

		expect(props.creatorUsername).toBe("marta");
		expect(props.initialStatus).toBe(status);
	});

	it.each([
		["a visitor", null, "member", false],
		["who asked to participate", "lia", "member", true],
		["who participates", "noemi", "member", false],
		["who created it", "marta", "moderator", false],
	])(
		"says where %s stands",
		async (_who, name, initialRole, initialFollowing) => {
			if (name) signIn(name);

			expect(await render()).toMatchObject({ initialRole, initialFollowing });
		},
	);
});
