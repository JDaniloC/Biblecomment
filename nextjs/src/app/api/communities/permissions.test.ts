import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	makeCommunityRepo,
	makeFollowRepo,
	makeMembershipRepo,
} from "@/application/use-cases/__fakes__/communityRepos";

/** Who each group route lets through, over in-memory repositories. */

const mocks = vi.hoisted(() => ({
	auth: vi.fn(),
	findById: vi.fn(),
	findByEmail: vi.fn(),
	communities: {} as unknown,
	memberships: {} as unknown,
	follows: {} as unknown,
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/logger", () => ({
	logger: { error: vi.fn(), warn: vi.fn() },
}));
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
		findById = (id: string) => mocks.findById(id);
		// skipcq: JS-0105
		findByEmail = (email: string) => mocks.findByEmail(email);
		// skipcq: JS-0105
		findManyByIds = (ids: string[]) =>
			Promise.resolve(
				ids.map((id) => ({ _id: id, username: id.replace("u-", "") })),
			);
	},
}));
vi.mock("@/infrastructure/repositories/MongoNotificationRepository", () => ({
	MongoNotificationRepository: class {
		// skipcq: JS-0105
		existsFor = () => Promise.resolve(false);
		// skipcq: JS-0105
		createMany = () => Promise.resolve(0);
		// skipcq: JS-0105
		create = () => Promise.resolve(null);
	},
}));
vi.mock("@/infrastructure/repositories/MongoCommentRepository", () => ({
	MongoCommentRepository: class {
		// skipcq: JS-0105
		findByUsernamesPaginated = (usernames: string[]) =>
			Promise.resolve({
				items: usernames.map((username) => ({
					_id: `k-${username}`,
					text: "Nota inventada.",
					username,
					bookReference: "Gn 1:1",
					tags: [],
				})),
				total: usernames.length,
			});
	},
}));

const list = await import("./route");
const detail = await import("./[slug]/route");
const follow = await import("./[slug]/follow/route");
const join = await import("./[slug]/join/route");
const moderators = await import("./[slug]/moderators/[userId]/route");
const answer = await import("./[slug]/requests/[userId]/route");
const member = await import("./[slug]/members/[userId]/route");
const comments = await import("./[slug]/comments/route");
const { createCommunityAction } = await import("@/app/actions/communities");

const account = (id: string, over: Record<string, unknown> = {}) => ({
	_id: id,
	email: `${id}@example.com`,
	username: id.replace("u-", ""),
	emailVerifiedAt: new Date(),
	...over,
});

/** Signs `id` in; `over` is what the account's record says beyond the usual. */
function signIn(id: string, over: Record<string, unknown> = {}) {
	const record = account(id, over);
	mocks.auth.mockResolvedValue({
		user: { id, email: record.email, username: record.username },
	});
	mocks.findById.mockResolvedValue(record);
	mocks.findByEmail.mockResolvedValue(record);
}

const send = (method: string, body?: string) =>
	new Request("http://localhost/api/communities", { method, body });
const group = (slug = "alpha") => ({ params: Promise.resolve({ slug }) });
const person = (userId: string, slug = "alpha") => ({
	params: Promise.resolve({ slug, userId }),
});

let communities: ReturnType<typeof makeCommunityRepo>;
let memberships: ReturnType<typeof makeMembershipRepo>;
let follows: ReturnType<typeof makeFollowRepo>;
let communityId: string;

/** Marta created the group, Noemi helps lead it, Davi participates, Lia asked. */
beforeEach(async () => {
	vi.clearAllMocks();
	communities = makeCommunityRepo();
	memberships = makeMembershipRepo();
	follows = makeFollowRepo();
	mocks.communities = communities;
	mocks.memberships = memberships;
	mocks.follows = follows;
	mocks.auth.mockResolvedValue(null);
	const created = await communities.create({
		slug: "alpha",
		name: "Alpha",
		description: "Leitura em grupo",
		createdBy: "u-marta",
	});
	communityId = created._id ?? "";
	await memberships.seedCreator("u-marta", communityId);
	await memberships.seedCreator("u-noemi", communityId);
	await memberships.createRequest("u-davi", communityId);
	await memberships.setStatus("u-davi", communityId, "approved");
	await memberships.createRequest("u-lia", communityId);
	await communities.incrementMemberCount(communityId, 3);
});

const statusOf = (id: string) => memberships.getStatus(id, communityId);

const WRITES: [string, () => Promise<Response>][] = [
	[
		"create",
		() =>
			list.POST(send("POST", JSON.stringify({ slug: "beta", name: "Beta" }))),
	],
	[
		"edit",
		() =>
			detail.PATCH(
				send("PATCH", JSON.stringify({ name: "Outro", description: "" })),
				group(),
			),
	],
	["delete", () => detail.DELETE(send("DELETE"), group())],
	["follow", () => follow.POST(send("POST"), group())],
	["unfollow", () => follow.DELETE(send("DELETE"), group())],
	["ask to participate", () => join.POST(send("POST"), group())],
	["leave", () => join.DELETE(send("DELETE"), group())],
	["remove a person", () => member.DELETE(send("DELETE"), person("u-davi"))],
	["promote", () => moderators.POST(send("POST"), person("u-davi"))],
	["demote", () => moderators.DELETE(send("DELETE"), person("u-noemi"))],
	["approve", () => answer.POST(send("POST"), person("u-lia"))],
	["reject", () => answer.DELETE(send("DELETE"), person("u-lia"))],
];

describe("every write to a group needs a session still in use", () => {
	const unchanged = async () => {
		expect(await communities.findBySlug("beta")).toBeNull();
		expect(await communities.findBySlug("alpha")).toMatchObject({
			name: "Alpha",
			memberCount: 3,
			followerCount: 0,
		});
		expect(await statusOf("u-davi")).toBe("approved");
		expect(await statusOf("u-lia")).toBe("pending");
		expect(await memberships.isModerator("u-noemi", communityId)).toBe(true);
		expect(await memberships.isModerator("u-davi", communityId)).toBe(false);
	};

	it.each(WRITES)("answers 401 to %s when signed out", async (_name, run) => {
		expect((await run()).status).toBe(401);
		await unchanged();
	});

	it.each(WRITES)(
		"answers 401 to %s from a disabled account",
		async (_name, run) => {
			signIn("u-marta", { disabledAt: new Date() });

			expect((await run()).status).toBe(401);
			await unchanged();
		},
	);

	it("answers 401 to a session from before the password changed", async () => {
		signIn("u-marta", { sessionVersion: 2 });

		expect((await follow.POST(send("POST"), group())).status).toBe(401);
	});

	it("tells the create form the same", async () => {
		signIn("u-marta", { disabledAt: new Date() });

		expect(await createCommunityAction({ slug: "beta", name: "Beta" })).toEqual(
			{ ok: false, error: "Unauthorized" },
		);
		await unchanged();
	});
});

describe("POST /[slug]/join", () => {
	it("asks for a confirmed e-mail", async () => {
		signIn("u-rute", { emailVerifiedAt: undefined });

		const res = await join.POST(send("POST"), group());

		expect(res.status).toBe(403);
		expect(await res.json()).toEqual({
			error: "Verifique seu e-mail para participar.",
		});
		expect(await statusOf("u-rute")).toBeNull();
	});

	it("takes the request of a confirmed account", async () => {
		signIn("u-rute");

		const res = await join.POST(send("POST"), group());

		expect(await res.json()).toEqual({ status: "pending" });
	});
});

describe("DELETE /[slug]/join", () => {
	it("keeps the creator in the group", async () => {
		signIn("u-marta");

		const res = await join.DELETE(send("DELETE"), group());

		expect(res.status).toBe(403);
		expect(await res.json()).toEqual({
			error: "Quem criou o grupo não pode sair dele.",
		});
		expect(await statusOf("u-marta")).toBe("approved");
		expect(await communities.findBySlug("alpha")).toMatchObject({
			memberCount: 3,
		});
	});

	it("lets anyone else leave", async () => {
		signIn("u-noemi");

		const res = await join.DELETE(send("DELETE"), group());

		expect(await res.json()).toEqual({ removed: true, wasApproved: true });
		expect(await statusOf("u-noemi")).toBeNull();
	});
});

describe("GET /[slug]", () => {
	it.each([
		["a participant", "u-davi", true],
		["someone waiting for approval", "u-lia", false],
		["someone from outside", "u-rute", false],
	])("says whether %s is a member", async (_who, id, isMember) => {
		signIn(id);

		const res = await detail.GET(send("GET"), group());

		expect((await res.json()).isMember).toBe(isMember);
	});
});

describe("PATCH /[slug]", () => {
	const changes = { name: "Vigias", description: "Cedo.", slug: "outro" };
	const patch = (body: unknown = changes, slug = "alpha") =>
		detail.PATCH(send("PATCH", JSON.stringify(body)), group(slug));

	it.each([
		["the creator", "u-marta", false],
		["a site moderator", "u-rute", true],
	])(
		"answers %s with the group in its public shape",
		async (_who, id, moderator) => {
			signIn(id, { moderator });

			const res = await patch();

			expect(res.status).toBe(200);
			const { community } = await res.json();
			expect(community).toMatchObject({
				slug: "alpha",
				name: "Vigias",
				description: "Cedo.",
			});
			expect(community).not.toHaveProperty("createdBy");
		},
	);

	it.each([
		["a helper", "u-noemi"],
		["a participant", "u-davi"],
		["someone from outside", "u-rute"],
	])("answers 403 to %s", async (_who, id) => {
		signIn(id);

		expect((await patch()).status).toBe(403);
		expect(await communities.findBySlug("alpha")).toMatchObject({
			name: "Alpha",
		});
	});

	it("answers 404 for a group that does not exist", async () => {
		signIn("u-marta");

		expect((await patch(changes, "ghost")).status).toBe(404);
	});

	it.each([
		["a name that is too short", { name: "a", description: "" }],
		["a name that is only spaces", { name: "   ", description: "" }],
		["no description", { name: "Vigias" }],
		[
			"a description over 500",
			{ name: "Vigias", description: "a".repeat(501) },
		],
	])("answers 400 to %s", async (_what, body) => {
		signIn("u-marta");

		expect((await patch(body)).status).toBe(400);
		expect(await communities.findBySlug("alpha")).toMatchObject({
			name: "Alpha",
			description: "Leitura em grupo",
		});
	});

	it("answers 400 to a body that is not JSON", async () => {
		signIn("u-marta");

		const res = await detail.PATCH(send("PATCH", "{"), group());

		expect(res.status).toBe(400);
	});
});

describe("DELETE /[slug]/members/[userId]", () => {
	const remove = (id: string, slug = "alpha") =>
		member.DELETE(send("DELETE"), person(id, slug));

	it.each([
		["the creator", "u-marta", false],
		["a helper", "u-noemi", false],
		["a site moderator", "u-rute", true],
	])("lets %s remove a participant", async (_who, id, moderator) => {
		signIn(id, { moderator });

		const res = await remove("u-davi");

		expect(await res.json()).toEqual({ ok: true });
		expect(await statusOf("u-davi")).toBeNull();
	});

	it("answers 403 to a participant", async () => {
		signIn("u-davi");

		expect((await remove("u-noemi")).status).toBe(403);
		expect(await statusOf("u-noemi")).toBe("approved");
	});

	it.each([
		["someone waiting for approval", "u-lia", "alpha"],
		["a group that does not exist", "u-davi", "ghost"],
	])("answers 404 for %s", async (_what, id, slug) => {
		signIn("u-marta");

		expect((await remove(id, slug)).status).toBe(404);
	});

	it("answers 409 about the creator", async () => {
		signIn("u-rute", { moderator: true });

		const res = await remove("u-marta");

		expect(res.status).toBe(409);
		expect(await res.json()).toEqual({
			error: "Quem criou o grupo não pode ser retirado dele.",
		});
	});
});

describe("GET /[slug]/comments", () => {
	it("gives anyone the notes with their authors, uncached", async () => {
		const res = await comments.GET(send("GET"), group());

		expect(res.headers.get("cache-control")).toBe("private, no-store");
		const { items } = await res.json();
		expect(items.map((note: { username: string }) => note.username)).toEqual([
			"marta",
			"noemi",
			"davi",
		]);
	});
});
