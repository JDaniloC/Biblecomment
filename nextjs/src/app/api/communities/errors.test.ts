import { beforeEach, describe, expect, it, vi } from "vitest";

/** What the answers of the group routes say when something goes wrong. */

const mocks = vi.hoisted(() => ({
	auth: vi.fn(),
	findByEmail: vi.fn(),
	findById: vi.fn(),
	findBySlug: vi.fn(),
	countCreatedBy: vi.fn(),
	logError: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/logger", () => ({ logger: { error: mocks.logError } }));
vi.mock("@/infrastructure/repositories/MongoUserRepository", () => ({
	MongoUserRepository: class {
		findByEmail = mocks.findByEmail;
		findById = mocks.findById;
	},
}));
vi.mock("@/infrastructure/repositories/MongoCommunityRepository", () => ({
	MongoCommunityRepository: class {
		findBySlug = mocks.findBySlug;
		countCreatedBy = mocks.countCreatedBy;
	},
}));
vi.mock(
	"@/infrastructure/repositories/MongoCommunityMembershipRepository",
	() => ({ MongoCommunityMembershipRepository: vi.fn() }),
);
vi.mock("@/infrastructure/repositories/MongoCommunityFollowRepository", () => ({
	MongoCommunityFollowRepository: vi.fn(),
}));
vi.mock("@/infrastructure/repositories/MongoNotificationRepository", () => ({
	MongoNotificationRepository: vi.fn(),
}));

const follow = await import("./[slug]/follow/route");
const join = await import("./[slug]/join/route");
const moderators = await import("./[slug]/moderators/[userId]/route");
const requests = await import("./[slug]/requests/route");
const request = await import("./[slug]/requests/[userId]/route");
const detail = await import("./[slug]/route");
const member = await import("./[slug]/members/[userId]/route");
const list = await import("./route");
const { createCommunityAction } = await import("@/app/actions/communities");

const INTERNAL = "E11000 duplicate key in bc.communities";
const verified = {
	_id: "u-bob",
	email: "bob@example.com",
	username: "bob",
	emailVerifiedAt: new Date(),
};
const form = { slug: "alpha", name: "Alpha", description: "" };

const bySlug = { params: Promise.resolve({ slug: "alpha" }) };
const byUser = {
	params: Promise.resolve({ slug: "alpha", userId: "u-carol" }),
};
const call = (method: string) =>
	new Request("http://localhost/api/communities", { method });
const edit = () =>
	detail.PATCH(
		new Request("http://localhost/api/communities", {
			method: "PATCH",
			body: JSON.stringify(form),
		}),
		bySlug,
	);
const create = () =>
	list.POST(
		new Request("http://localhost/api/communities", {
			method: "POST",
			body: JSON.stringify(form),
		}),
	);

beforeEach(() => {
	vi.clearAllMocks();
	mocks.auth.mockResolvedValue({
		user: { id: "u-bob", email: verified.email },
	});
	mocks.findByEmail.mockResolvedValue(verified);
	mocks.findById.mockResolvedValue(verified);
	mocks.findBySlug.mockRejectedValue(new Error(INTERNAL));
	mocks.countCreatedBy.mockResolvedValue(0);
});

describe("an unexpected failure in a group route", () => {
	it.each([
		["follow", () => follow.POST(call("POST"), bySlug)],
		["unfollow", () => follow.DELETE(call("DELETE"), bySlug)],
		["ask to participate", () => join.POST(call("POST"), bySlug)],
		["leave", () => join.DELETE(call("DELETE"), bySlug)],
		["promote", () => moderators.POST(call("POST"), byUser)],
		["demote", () => moderators.DELETE(call("DELETE"), byUser)],
		["list requests", () => requests.GET(call("GET"), bySlug)],
		["approve", () => request.POST(call("POST"), byUser)],
		["reject", () => request.DELETE(call("DELETE"), byUser)],
		["delete", () => detail.DELETE(call("DELETE"), bySlug)],
		["edit", edit],
		["remove a person", () => member.DELETE(call("DELETE"), byUser)],
		["create", create],
	])("answers %s with a plain message and logs it", async (_name, run) => {
		const res = await run();

		expect(res.status).toBe(500);
		expect(await res.json()).toEqual({ error: "Internal server error" });
		expect(mocks.logError).toHaveBeenCalled();
	});

	it("tells the create form to try again", async () => {
		const result = await createCommunityAction(form);

		expect(result).toEqual({
			ok: false,
			error: "Não foi possível criar o grupo. Tente de novo.",
		});
		expect(mocks.logError).toHaveBeenCalled();
	});
});

describe("a creation the rules refuse", () => {
	const unverified = { ...verified, emailVerifiedAt: undefined };
	const full = () => {
		mocks.findBySlug.mockResolvedValue(null);
		mocks.countCreatedBy.mockResolvedValue(3);
	};

	it("says to verify the e-mail first", async () => {
		mocks.findByEmail.mockResolvedValue(unverified);
		const error = "Verifique seu e-mail para participar.";

		expect(await createCommunityAction(form)).toEqual({ ok: false, error });
		const res = await create();
		expect(res.status).toBe(403);
		expect(await res.json()).toEqual({ error });
	});

	it("says the limit of three groups was reached", async () => {
		full();
		const error = "Você atingiu o limite de 3 grupos criados.";

		expect(await createCommunityAction(form)).toEqual({ ok: false, error });
		full();
		const res = await create();
		expect(res.status).toBe(403);
		expect(await res.json()).toEqual({ error });
	});
});
