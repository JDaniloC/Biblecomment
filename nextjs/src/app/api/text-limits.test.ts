import { beforeEach, describe, expect, it, vi } from "vitest";

/** What the API answers to a name or description over its limit. */

const mocks = vi.hoisted(() => ({
	auth: vi.fn(),
	findByEmail: vi.fn(),
	findById: vi.fn(),
	findBySlug: vi.fn(),
	write: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/logger", () => ({
	logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/infrastructure/repositories/MongoUserRepository", () => ({
	MongoUserRepository: class {
		findByEmail = mocks.findByEmail;
		findById = mocks.findById;
		// skipcq: JS-0105
		isUsernameHeld = () => Promise.resolve(false);
		create = mocks.write;
		update = mocks.write;
	},
}));
vi.mock("@/infrastructure/repositories/MongoCommunityRepository", () => ({
	MongoCommunityRepository: class {
		findBySlug = mocks.findBySlug;
		// skipcq: JS-0105
		countCreatedBy = () => Promise.resolve(0);
		create = mocks.write;
		updateDetails = mocks.write;
	},
}));
vi.mock(
	"@/infrastructure/repositories/MongoPushSubscriptionRepository",
	() => ({
		MongoPushSubscriptionRepository: class {
			// skipcq: JS-0105
			deleteAllByUsername = () => Promise.resolve();
		},
	}),
);
vi.mock(
	"@/infrastructure/repositories/MongoReadingReminderPreferenceRepository",
	() => ({
		MongoReadingReminderPreferenceRepository: class {
			// skipcq: JS-0105
			deleteByUsername = () => Promise.resolve();
		},
	}),
);
vi.mock("@/infrastructure/repositories/MongoNotificationRepository", () => ({
	MongoNotificationRepository: class {
		// skipcq: JS-0105
		deleteForUser = () => Promise.resolve();
	},
}));

const users = await import("./users/route");
const groups = await import("./communities/route");
const group = await import("./communities/[slug]/route");

/** One character to a reader, two to `String.length`. */
const emoji = (count: number) => "\u{1F600}".repeat(count);

const person = {
	_id: "u-bob",
	email: "bob@example.com",
	username: "bob",
	emailVerifiedAt: new Date(),
};
const bySlug = { params: Promise.resolve({ slug: "alpha" }) };
const send = (method: string, body: object) =>
	new Request("http://localhost/api", { method, body: JSON.stringify(body) });

const register = (displayName: string) =>
	users.POST(
		send("POST", {
			email: "ana@example.com",
			displayName,
			password: "segredo1",
			acceptedTerms: true,
		}),
	);
const rename = (displayName: string) =>
	users.PATCH(send("PATCH", { displayName }));
const createGroup = (name: string, description: string) =>
	groups.POST(send("POST", { slug: "alpha", name, description }));
const editGroup = (name: string, description: string) =>
	group.PATCH(send("PATCH", { name, description }), bySlug);

beforeEach(() => {
	vi.clearAllMocks();
	mocks.auth.mockResolvedValue({
		user: { id: person._id, email: person.email },
	});
	mocks.findByEmail.mockImplementation((email: string) =>
		Promise.resolve(email === person.email ? person : null),
	);
	mocks.findById.mockResolvedValue(person);
	mocks.findBySlug.mockResolvedValue(null);
	mocks.write.mockResolvedValue({ ...person, slug: "alpha" });
});

describe("a text over its limit as String.length counts it", () => {
	it.each([
		["a new account's name", () => register(`Jo${emoji(40)}`)],
		["a profile name", () => rename(emoji(41))],
		["a new group's name", () => createGroup(emoji(31), "")],
		["a new group's description", () => createGroup("Alpha", emoji(251))],
		[
			"an edited group's description",
			() => {
				mocks.findBySlug.mockResolvedValue({
					_id: "c-alpha",
					createdBy: person._id,
				});
				return editGroup("Alpha", emoji(251));
			},
		],
	])("answers 400 to %s and writes nothing", async (_what, run) => {
		const res = await run();

		expect(res.status).toBe(400);
		expect(mocks.write).not.toHaveBeenCalled();
	});
});

describe("a profile name of spaces only", () => {
	it("answers 400 and writes nothing", async () => {
		const res = await rename("   ");

		expect(res.status).toBe(400);
		expect(mocks.write).not.toHaveBeenCalled();
	});
});
