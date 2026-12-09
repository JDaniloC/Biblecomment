import { describe, it, expect, beforeEach } from "vitest";
import {
	CreateCommunityUseCase,
	RequestJoinCommunityUseCase,
	ListJoinRequestsUseCase,
	ApproveMemberUseCase,
	RejectMemberUseCase,
	SetModeratorUseCase,
	FollowCommunityUseCase,
	UnfollowCommunityUseCase,
	MyFollowedCommunitiesUseCase,
	MyFollowStatusUseCase,
	ListCommunityMembersUseCase,
	DeleteCommunityUseCase,
	GetReadingGroupUseCase,
	HandOverOwnedCommunitiesUseCase,
	MAX_COMMUNITIES_PER_USER,
	RemoveMemberUseCase,
	UpdateCommunityUseCase,
	CREATOR_STAYS_MESSAGE,
} from "./CommunityUseCases";
import type { INotificationRepository } from "@/domain/repositories/INotificationRepository";
import type { IUserRepository } from "@/domain/repositories/IUserRepository";
import {
	makeCommunityRepo,
	makeFollowRepo,
	makeMembershipRepo,
} from "./__fakes__/communityRepos";
import type { Notification } from "@/domain/entities/Notification";
import type { User } from "@/domain/entities/User";

function makeUserRepo(users: Record<string, User>): IUserRepository {
	return {
		findByEmail: async (email) => users[email] ?? null,
		findByUsername: async (u) =>
			Object.values(users).find((x) => x.username === u) ?? null,
		findById: async () => null,
		findByUsernamePublic: async () => null,
		searchByUsernamePrefix: async () => [],
		findByUsernames: async () => [],
		findManyByIds: async () => [],
		findAll: async () => [],
		findAllPaginated: async () => [],
		findForModeration: async () => ({ items: [], nextCursor: null }),
		create: async () => {
			throw new Error("not implemented");
		},
		updatePasswordById: async () => null,
		update: async () => null,
		markTutorialCompleted: async () => {},
		addBadges: async () => [],
		setDisabled: async () => null,
		setEmailVerified: async () => {},
		setPendingEmail: async () => {},
		clearPendingEmail: async () => {},
		promotePendingEmail: async () => {},
		findByEmailOrPendingEmail: async () => null,
		delete: async () => {},
		deleteById: async () => false,
		beginDeletion: async () => null,
		replaceDisabledBy: async () => 0,
		findPendingDeletions: async () => [],
		isUsernameHeld: async () => false,
		clearRenameFrom: async () => {},
		beginRename: async () => null,
		findPendingRenames: async () => [],
	};
}

const alice: User = {
	_id: "u-alice",
	email: "alice@example.com",
	username: "alice",
	displayName: "Alice",
	password: "hash",
	state: "SP",
	belief: "catholic",
	showBelief: false,
	moderator: false,
	tutorialsCompleted: [],
	badges: [],
	emailVerifiedAt: new Date(),
};

/** Every id is an account with a confirmed e-mail. */
const confirmedAccounts: IUserRepository = {
	...makeUserRepo({}),
	findById: (id) => Promise.resolve({ ...alice, _id: id, username: id }),
};

describe("CreateCommunityUseCase", () => {
	let communityRepo: ReturnType<typeof makeCommunityRepo>;
	let userRepo: IUserRepository;
	let membershipRepo: ReturnType<typeof makeMembershipRepo>;
	let followRepo: ReturnType<typeof makeFollowRepo>;
	let usecase: CreateCommunityUseCase;

	beforeEach(() => {
		communityRepo = makeCommunityRepo();
		userRepo = makeUserRepo({ "alice@example.com": alice });
		membershipRepo = makeMembershipRepo();
		followRepo = makeFollowRepo();
		usecase = new CreateCommunityUseCase(
			communityRepo,
			userRepo,
			membershipRepo,
			followRepo,
		);
	});

	it("creates a community owned by the actor", async () => {
		const c = await usecase.execute({
			actorEmail: "alice@example.com",
			slug: "reformados",
			name: "Reformados",
			description: "comunidade reformada",
		});
		expect(c._id).toBeDefined();
		expect(c.slug).toBe("reformados");
		expect(c.createdBy).toBe("u-alice");
	});

	it("seeds the creator as an approved moderator and auto-follows", async () => {
		const c = await usecase.execute({
			actorEmail: "alice@example.com",
			slug: "reformados",
			name: "Reformados",
		});
		// Creator must be an approved member — otherwise their own comments
		// wouldn't associate with the community (link is derived from
		// approved membership).
		expect(await membershipRepo.getStatus("u-alice", c._id!)).toBe("approved");
		expect(await membershipRepo.isModerator("u-alice", c._id!)).toBe(true);
		expect(await followRepo.isFollowing("u-alice", c._id!)).toBe(true);
		// Counters reflect the seeded creator.
		const stored = await communityRepo.findBySlug("reformados");
		expect(stored?.memberCount).toBe(1);
		expect(stored?.followerCount).toBe(1);
	});

	it("rejects invalid slugs", async () => {
		await expect(
			usecase.execute({
				actorEmail: "alice@example.com",
				slug: "X X",
				name: "Bad",
			}),
		).rejects.toThrow(/slug/i);
	});

	it.each(["new", "mine", "me", "novo", "criar", "NEW"])(
		"treats the reserved address %s as taken",
		async (slug) => {
			await expect(
				usecase.execute({
					actorEmail: "alice@example.com",
					slug,
					name: "Reservado",
				}),
			).rejects.toThrow("Slug already in use");
			expect(await communityRepo.countCreatedBy("u-alice")).toBe(0);
		},
	);

	it("accepts an address that only starts like a reserved one", async () => {
		const created = await usecase.execute({
			actorEmail: "alice@example.com",
			slug: "news",
			name: "News",
		});
		expect(created.slug).toBe("news");
	});

	it("rejects duplicate slugs", async () => {
		await usecase.execute({
			actorEmail: "alice@example.com",
			slug: "reformados",
			name: "Reformados",
		});
		await expect(
			usecase.execute({
				actorEmail: "alice@example.com",
				slug: "reformados",
				name: "Outro nome",
			}),
		).rejects.toThrow(/in use/i);
	});

	it("enforces the per-user creation cap", async () => {
		for (let i = 0; i < MAX_COMMUNITIES_PER_USER; i++) {
			await usecase.execute({
				actorEmail: "alice@example.com",
				slug: `slug-${i}`,
				name: `Comunidade ${i}`,
			});
		}
		await expect(
			usecase.execute({
				actorEmail: "alice@example.com",
				slug: "one-more",
				name: "One more",
			}),
		).rejects.toThrow(/limit/i);
	});

	it("holds site moderators to the same cap", async () => {
		const moderating = new CreateCommunityUseCase(
			communityRepo,
			makeUserRepo({ "alice@example.com": { ...alice, moderator: true } }),
			membershipRepo,
			followRepo,
		);
		const open = (slug: string) =>
			moderating.execute({
				actorEmail: "alice@example.com",
				slug,
				name: "Grupo",
			});
		await open("um-grupo");
		await open("dois-grupos");
		await open("tres-grupos");

		await expect(open("quatro-grupos")).rejects.toThrow(/limit/i);
	});

	it("rejects unknown actor", async () => {
		await expect(
			usecase.execute({
				actorEmail: "ghost@example.com",
				slug: "ghosts",
				name: "Ghosts",
			}),
		).rejects.toThrow(/actor/i);
	});

	it("rejects an actor whose account is being deleted", async () => {
		const deleting: User = {
			...alice,
			deletion: {
				requestedAt: new Date(),
				communityIds: [],
				discussionIds: [],
			},
		};
		const uc = new CreateCommunityUseCase(
			communityRepo,
			makeUserRepo({ "alice@example.com": deleting }),
			membershipRepo,
			followRepo,
		);

		await expect(
			uc.execute({
				actorEmail: "alice@example.com",
				slug: "reformados",
				name: "Reformados",
			}),
		).rejects.toThrow(/actor/i);
		expect(await communityRepo.findBySlug("reformados")).toBeNull();
	});

	it("rejects when actor email is not verified", async () => {
		const unverifiedAlice: User = { ...alice, emailVerifiedAt: undefined };
		const localUserRepo = makeUserRepo({
			"alice@example.com": unverifiedAlice,
		});
		const uc = new CreateCommunityUseCase(
			communityRepo,
			localUserRepo,
			membershipRepo,
			followRepo,
		);

		await expect(
			uc.execute({
				actorEmail: "alice@example.com",
				slug: "reformados",
				name: "Reformados",
			}),
		).rejects.toThrow(/verifique|email_not_verified/i);

		// No community must have been created.
		expect(await communityRepo.findBySlug("reformados")).toBeNull();
	});
});

describe("Community moderation use-cases", () => {
	let communityRepo: ReturnType<typeof makeCommunityRepo>;
	let membershipRepo: ReturnType<typeof makeMembershipRepo>;
	let communityId: string;

	beforeEach(async () => {
		communityRepo = makeCommunityRepo();
		membershipRepo = makeMembershipRepo();
		const c = await communityRepo.create({
			slug: "alpha",
			name: "Alpha",
			description: "",
			createdBy: "creator",
		});
		communityId = c._id!;
	});

	it("RequestJoinCommunityUseCase creates a pending membership", async () => {
		const uc = new RequestJoinCommunityUseCase(
			communityRepo,
			membershipRepo,
			confirmedAccounts,
		);
		await uc.execute({ slug: "alpha", userId: "u1" });
		expect(
			await membershipRepo.listByStatus(communityId, "pending"),
		).toHaveLength(1);
	});

	it("RequestJoin throws on unknown community", async () => {
		const uc = new RequestJoinCommunityUseCase(
			communityRepo,
			membershipRepo,
			confirmedAccounts,
		);
		await expect(uc.execute({ slug: "ghost", userId: "u1" })).rejects.toThrow(
			/não encontrada/i,
		);
	});

	it("ApproveMemberUseCase rejects when actor is not a moderator", async () => {
		const uc = new ApproveMemberUseCase(communityRepo, membershipRepo);
		await expect(
			uc.execute({ slug: "alpha", actorId: "stranger", targetUserId: "u1" }),
		).rejects.toThrow(/moderador/i);
	});

	it("ApproveMember approves and bumps memberCount when actor is moderator", async () => {
		await membershipRepo.createRequest("u1", communityId);
		await membershipRepo.createRequest("mod", communityId);
		await membershipRepo.setStatus("mod", communityId, "approved");
		await membershipRepo.setRole("mod", communityId, "moderator");

		const uc = new ApproveMemberUseCase(communityRepo, membershipRepo);
		await uc.execute({ slug: "alpha", actorId: "mod", targetUserId: "u1" });

		expect(await membershipRepo.approvedUserIds(communityId)).toContain("u1");
		expect((await communityRepo.findBySlug("alpha"))?.memberCount).toBe(1);
	});

	it("ListJoinRequestsUseCase: moderator sees pending, stranger is rejected", async () => {
		await membershipRepo.createRequest("u1", communityId);
		await membershipRepo.createRequest("mod", communityId);
		await membershipRepo.setStatus("mod", communityId, "approved");
		await membershipRepo.setRole("mod", communityId, "moderator");

		const uc = new ListJoinRequestsUseCase(communityRepo, membershipRepo);
		const pending = await uc.execute({ slug: "alpha", actorId: "mod" });
		expect(pending.map((m) => m.userId)).toContain("u1");
		await expect(
			uc.execute({ slug: "alpha", actorId: "stranger" }),
		).rejects.toThrow(/moderador/i);
	});

	it("RejectMemberUseCase removes the membership", async () => {
		await membershipRepo.createRequest("u1", communityId);
		await membershipRepo.createRequest("mod", communityId);
		await membershipRepo.setStatus("mod", communityId, "approved");
		await membershipRepo.setRole("mod", communityId, "moderator");

		const uc = new RejectMemberUseCase(communityRepo, membershipRepo);
		await uc.execute({ slug: "alpha", actorId: "mod", targetUserId: "u1" });
		expect(
			await membershipRepo.listByStatus(communityId, "pending"),
		).toHaveLength(0);
	});

	it("SetModeratorUseCase: only the creator can promote", async () => {
		await membershipRepo.createRequest("u1", communityId);
		await membershipRepo.setStatus("u1", communityId, "approved");

		const uc = new SetModeratorUseCase(communityRepo, membershipRepo);
		await expect(
			uc.execute({
				slug: "alpha",
				actorId: "not-creator",
				targetUserId: "u1",
				makeModerator: true,
			}),
		).rejects.toThrow(/criador/i);

		await uc.execute({
			slug: "alpha",
			actorId: "creator",
			targetUserId: "u1",
			makeModerator: true,
		});
		expect(await membershipRepo.isModerator("u1", communityId)).toBe(true);
	});
});

describe("Community follow use-cases (plan_community follow-up)", () => {
	let communityRepo: ReturnType<typeof makeCommunityRepo>;
	let membershipRepo: ReturnType<typeof makeMembershipRepo>;
	let followRepo: ReturnType<typeof makeFollowRepo>;
	let communityId: string;

	beforeEach(async () => {
		communityRepo = makeCommunityRepo();
		membershipRepo = makeMembershipRepo();
		followRepo = makeFollowRepo();
		const c = await communityRepo.create({
			slug: "alpha",
			name: "Alpha",
			description: "",
			createdBy: "creator",
		});
		communityId = c._id!;
	});

	it("FollowCommunityUseCase increments followerCount on first follow only", async () => {
		const uc = new FollowCommunityUseCase(communityRepo, followRepo);
		const first = await uc.execute({ slug: "alpha", userId: "u1" });
		expect(first.alreadyFollowed).toBe(false);
		expect((await communityRepo.findBySlug("alpha"))?.followerCount).toBe(1);

		// Idempotent — second tap doesn't double-count.
		const second = await uc.execute({ slug: "alpha", userId: "u1" });
		expect(second.alreadyFollowed).toBe(true);
		expect((await communityRepo.findBySlug("alpha"))?.followerCount).toBe(1);
	});

	it("UnfollowCommunityUseCase only decrements when a row was actually removed", async () => {
		const f = new FollowCommunityUseCase(communityRepo, followRepo);
		const u = new UnfollowCommunityUseCase(communityRepo, followRepo);
		await f.execute({ slug: "alpha", userId: "u1" });
		expect((await communityRepo.findBySlug("alpha"))?.followerCount).toBe(1);

		const ok = await u.execute({ slug: "alpha", userId: "u1" });
		expect(ok.didRemove).toBe(true);
		expect((await communityRepo.findBySlug("alpha"))?.followerCount).toBe(0);

		// Unfollowing again is a no-op (doesn't go negative).
		const noop = await u.execute({ slug: "alpha", userId: "u1" });
		expect(noop.didRemove).toBe(false);
		expect((await communityRepo.findBySlug("alpha"))?.followerCount).toBe(0);
	});

	it("MyFollowedCommunitiesUseCase preserves newest-follow-first order", async () => {
		await communityRepo.create({
			slug: "beta",
			name: "Beta",
			description: "",
			createdBy: "creator",
		});
		const f = new FollowCommunityUseCase(communityRepo, followRepo);
		await f.execute({ slug: "alpha", userId: "u1" });
		// Bump timestamp so beta is strictly newer.
		await new Promise((r) => setTimeout(r, 5));
		await f.execute({ slug: "beta", userId: "u1" });

		const uc = new MyFollowedCommunitiesUseCase(communityRepo, followRepo);
		const list = await uc.execute("u1");
		expect(list.map((c) => c.slug)).toEqual(["beta", "alpha"]);
	});

	it("MyFollowStatusUseCase returns following:false for unknown community", async () => {
		const uc = new MyFollowStatusUseCase(communityRepo, followRepo);
		expect(await uc.execute({ slug: "ghost", userId: "u1" })).toEqual({
			following: false,
		});
	});

	it("ApproveMember auto-follows the approved member when follow repo is wired", async () => {
		await membershipRepo.createRequest("u1", communityId);
		await membershipRepo.createRequest("mod", communityId);
		await membershipRepo.setStatus("mod", communityId, "approved");
		await membershipRepo.setRole("mod", communityId, "moderator");

		const uc = new ApproveMemberUseCase(
			communityRepo,
			membershipRepo,
			followRepo,
		);
		await uc.execute({ slug: "alpha", actorId: "mod", targetUserId: "u1" });

		expect(await followRepo.isFollowing("u1", communityId)).toBe(true);
		expect((await communityRepo.findBySlug("alpha"))?.followerCount).toBe(1);
		// memberCount also bumped (existing behavior preserved).
		expect((await communityRepo.findBySlug("alpha"))?.memberCount).toBe(1);
	});

	it("ApproveMember without follow repo still works (back-compat)", async () => {
		await membershipRepo.createRequest("u1", communityId);
		await membershipRepo.createRequest("mod", communityId);
		await membershipRepo.setStatus("mod", communityId, "approved");
		await membershipRepo.setRole("mod", communityId, "moderator");

		// No follow repo — only the membership/memberCount side runs.
		const uc = new ApproveMemberUseCase(communityRepo, membershipRepo);
		await uc.execute({ slug: "alpha", actorId: "mod", targetUserId: "u1" });

		expect((await communityRepo.findBySlug("alpha"))?.memberCount).toBe(1);
		expect((await communityRepo.findBySlug("alpha"))?.followerCount).toBe(0);
	});

	describe("stale requests", () => {
		const liveUsers = (...ids: string[]) =>
			({
				findManyByIds: async (want: string[]) =>
					want
						.filter((id) => ids.includes(id))
						.map((id) => ({ _id: id, username: id }) as User),
			}) as unknown as IUserRepository;

		beforeEach(async () => {
			await membershipRepo.seedCreator("mod", communityId);
		});

		it("ApproveMember drops a request whose account was deleted instead of approving it", async () => {
			await membershipRepo.createRequest("ghost", communityId);
			const uc = new ApproveMemberUseCase(
				communityRepo,
				membershipRepo,
				followRepo,
				liveUsers("mod"),
			);

			await expect(
				uc.execute({ slug: "alpha", actorId: "mod", targetUserId: "ghost" }),
			).rejects.toThrow(/não encontrada/i);
			expect(await membershipRepo.getStatus("ghost", communityId)).toBeNull();
			expect(await followRepo.isFollowing("ghost", communityId)).toBe(false);
			const c = await communityRepo.findBySlug("alpha");
			expect(c).toMatchObject({ memberCount: 0, followerCount: 0 });
		});

		it("ApproveMember doesn't re-follow on a repeat approval", async () => {
			await membershipRepo.createRequest("u1", communityId);
			const uc = new ApproveMemberUseCase(
				communityRepo,
				membershipRepo,
				followRepo,
				liveUsers("mod", "u1"),
			);
			await uc.execute({ slug: "alpha", actorId: "mod", targetUserId: "u1" });
			// The member unfollows; a second (stale) approve must not undo that.
			await new UnfollowCommunityUseCase(communityRepo, followRepo).execute({
				slug: "alpha",
				userId: "u1",
			});

			const again = await uc.execute({
				slug: "alpha",
				actorId: "mod",
				targetUserId: "u1",
			});

			expect(again.changed).toBe(false);
			expect(await followRepo.isFollowing("u1", communityId)).toBe(false);
			expect((await communityRepo.findBySlug("alpha"))?.followerCount).toBe(0);
		});

		it("RejectMember refuses an approved member and leaves memberCount alone", async () => {
			await membershipRepo.createRequest("u1", communityId);
			await new ApproveMemberUseCase(communityRepo, membershipRepo).execute({
				slug: "alpha",
				actorId: "mod",
				targetUserId: "u1",
			});

			await expect(
				new RejectMemberUseCase(communityRepo, membershipRepo).execute({
					slug: "alpha",
					actorId: "mod",
					targetUserId: "u1",
				}),
			).rejects.toThrow(/não encontrada/i);
			expect(await membershipRepo.getStatus("u1", communityId)).toBe(
				"approved",
			);
			expect((await communityRepo.findBySlug("alpha"))?.memberCount).toBe(1);
		});
	});
});

describe("ListCommunityMembersUseCase", () => {
	it("sorts creator → moderators (alphabetical) → members (alphabetical)", async () => {
		const communityRepo = makeCommunityRepo();
		const membershipRepo = makeMembershipRepo();
		const c = await communityRepo.create({
			slug: "alpha",
			name: "Alpha",
			description: "",
			createdBy: "u-alice",
		});
		// alice is the creator; carol is moderator; bob + dave are plain members.
		const userRepo: IUserRepository = {
			findByEmail: async () => null,
			findByUsername: async () => null,
			findByUsernamePublic: async () => null,
			searchByUsernamePrefix: async () => [],
			findByUsernames: async () => [],
			findManyByIds: async (ids) =>
				ids.map(
					(id) =>
						({
							_id: id,
							email: `${id}@x`,
							username:
								{
									"u-alice": "alice",
									"u-bob": "bob",
									"u-carol": "carol",
									"u-dave": "dave",
								}[id] ?? id,
							password: "",
							state: "",
							belief: "",
							showBelief: false,
							moderator: false,
							tutorialsCompleted: [],
							badges: [],
						}) as User,
				),
			findAll: async () => [],
			findAllPaginated: async () => [],
			findForModeration: () => Promise.resolve({ items: [], nextCursor: null }),
			create: async () => ({}) as User,
			updatePasswordById: async () => null,
			update: async () => null,
			markTutorialCompleted: async () => {},
			addBadges: async () => [],
			setDisabled: async () => null,
			setEmailVerified: async () => {},
			setPendingEmail: async () => {},
			clearPendingEmail: async () => {},
			promotePendingEmail: async () => {},
			findByEmailOrPendingEmail: async () => null,
			findById: async () => null,
			delete: async () => {},
			deleteById: async () => false,
			beginDeletion: async () => null,
			replaceDisabledBy: async () => 0,
			findPendingDeletions: async () => [],
			isUsernameHeld: async () => false,
			clearRenameFrom: async () => {},
			beginRename: async () => null,
			findPendingRenames: async () => [],
		};
		await membershipRepo.createRequest("u-alice", c._id!);
		await membershipRepo.setStatus("u-alice", c._id!, "approved");
		await membershipRepo.setRole("u-alice", c._id!, "moderator");
		await membershipRepo.createRequest("u-bob", c._id!);
		await membershipRepo.setStatus("u-bob", c._id!, "approved");
		await membershipRepo.createRequest("u-carol", c._id!);
		await membershipRepo.setStatus("u-carol", c._id!, "approved");
		await membershipRepo.setRole("u-carol", c._id!, "moderator");
		await membershipRepo.createRequest("u-dave", c._id!);
		await membershipRepo.setStatus("u-dave", c._id!, "approved");

		const list = await new ListCommunityMembersUseCase(
			communityRepo,
			membershipRepo,
			userRepo,
		).execute("alpha");

		expect(list.map((m) => m.username)).toEqual([
			"alice",
			"carol",
			"bob",
			"dave",
		]);
		expect(list[0].isCreator).toBe(true);
		expect(list[1].role).toBe("moderator");
		expect(list[2].role).toBe("member");
	});

	it("returns empty for unknown slug", async () => {
		const communityRepo = makeCommunityRepo();
		const membershipRepo = makeMembershipRepo();
		const userRepo = makeUserRepo({});
		const list = await new ListCommunityMembersUseCase(
			communityRepo,
			membershipRepo,
			userRepo,
		).execute("ghost");
		expect(list).toEqual([]);
	});
});

function makeNotificationsRepo(): INotificationRepository & {
	_rows: Notification[];
} {
	const rows: Notification[] = [];
	return {
		_rows: rows,
		create(n) {
			const doc: Notification = {
				...n,
				read: false,
				_id: `n-${rows.length + 1}`,
				createdAt: new Date(),
			};
			rows.push(doc);
			return Promise.resolve(doc);
		},
		createMany(many) {
			for (const n of many) {
				rows.push({
					...n,
					read: false,
					_id: `n-${rows.length + 1}`,
					createdAt: new Date(),
				});
			}
			return Promise.resolve(many.length);
		},
		async findByRecipient() {
			return [];
		},
		async countUnread() {
			return 0;
		},
		async markAsRead() {
			return null;
		},
		async markAllAsRead() {
			return 0;
		},
		async deleteForUser() {
			return 0;
		},
		async userHasMentioned() {
			return false;
		},
		existsFor(recipient, actor, type, opts = {}) {
			const { resourceId, since } = opts;
			return Promise.resolve(
				rows.some(
					(row) =>
						row.recipient === recipient &&
						row.actor === actor &&
						row.type === type &&
						(!resourceId || row.resourceId === resourceId) &&
						(!since || (row.createdAt ?? new Date(0)) >= since),
				),
			);
		},
		async renameUsername() {
			return 0;
		},
	};
}

function makeUserRepoWithIds(byId: Record<string, string>): IUserRepository {
	const confirmed = (id: string) =>
		byId[id] ? { ...alice, _id: id, username: byId[id] } : null;
	return {
		findByEmail: async () => null,
		findByUsername: async () => null,
		findByUsernamePublic: async () => null,
		searchByUsernamePrefix: async () => [],
		findByUsernames: async () => [],
		findManyByIds: async (ids) =>
			ids
				.filter((id) => byId[id])
				.map(
					(id) =>
						({
							_id: id,
							email: `${id}@x`,
							username: byId[id],
							password: "",
							state: "",
							belief: "",
							showBelief: false,
							moderator: false,
							tutorialsCompleted: [],
							badges: [],
						}) as User,
				),
		findAll: async () => [],
		findAllPaginated: async () => [],
		findForModeration: async () => ({ items: [], nextCursor: null }),
		create: async () => ({}) as User,
		updatePasswordById: async () => null,
		update: async () => null,
		markTutorialCompleted: async () => {},
		addBadges: async () => [],
		setDisabled: async () => null,
		setEmailVerified: async () => {},
		setPendingEmail: async () => {},
		clearPendingEmail: async () => {},
		promotePendingEmail: async () => {},
		findByEmailOrPendingEmail: async () => null,
		findById: (id) => Promise.resolve(confirmed(id)),
		delete: async () => {},
		deleteById: async () => false,
		beginDeletion: async () => null,
		replaceDisabledBy: async () => 0,
		findPendingDeletions: async () => [],
		isUsernameHeld: async () => false,
		clearRenameFrom: async () => {},
		beginRename: async () => null,
		findPendingRenames: async () => [],
	};
}

describe("Community notifications (plan_community follow-up)", () => {
	let communityRepo: ReturnType<typeof makeCommunityRepo>;
	let membershipRepo: ReturnType<typeof makeMembershipRepo>;
	let followRepo: ReturnType<typeof makeFollowRepo>;
	let notificationsRepo: ReturnType<typeof makeNotificationsRepo>;
	let userRepo: IUserRepository;
	let communityId: string;

	beforeEach(async () => {
		communityRepo = makeCommunityRepo();
		membershipRepo = makeMembershipRepo();
		followRepo = makeFollowRepo();
		notificationsRepo = makeNotificationsRepo();
		userRepo = makeUserRepoWithIds({
			"u-alice": "alice",
			"u-bob": "bob",
			"u-carol": "carol",
		});
		const c = await communityRepo.create({
			slug: "alpha",
			name: "Alpha",
			description: "",
			createdBy: "u-alice", // alice is creator
		});
		communityId = c._id!;
		// Alice is also an approved moderator (post-migration invariant).
		await membershipRepo.createRequest("u-alice", communityId);
		await membershipRepo.setStatus("u-alice", communityId, "approved");
		await membershipRepo.setRole("u-alice", communityId, "moderator");
	});

	it("RequestJoin notifies all moderators (and creator) but not the requester", async () => {
		// Add carol as a second moderator so we exercise the multi-recipient path.
		await membershipRepo.createRequest("u-carol", communityId);
		await membershipRepo.setStatus("u-carol", communityId, "approved");
		await membershipRepo.setRole("u-carol", communityId, "moderator");

		const uc = new RequestJoinCommunityUseCase(
			communityRepo,
			membershipRepo,
			userRepo,
			notificationsRepo,
		);
		await uc.execute({ slug: "alpha", userId: "u-bob" });

		const sent = notificationsRepo._rows;
		expect(sent).toHaveLength(2);
		expect(sent.every((n) => n.type === "community_join_requested")).toBe(true);
		expect(sent.map((n) => n.recipient).sort()).toEqual(["alice", "carol"]);
		expect(sent.every((n) => n.actor === "bob")).toBe(true);
	});

	it("the join notice opens the requests of the group", async () => {
		await new RequestJoinCommunityUseCase(
			communityRepo,
			membershipRepo,
			userRepo,
			notificationsRepo,
		).execute({ slug: "alpha", userId: "u-bob" });

		expect(notificationsRepo._rows.map((notice) => notice.url)).toEqual([
			"/communities/alpha?gerenciar=pedidos",
		]);
	});

	describe("one join notice per person and group in 7 days", () => {
		const DAY = 24 * 60 * 60 * 1000;
		const ask = (slug = "alpha") =>
			new RequestJoinCommunityUseCase(
				communityRepo,
				membershipRepo,
				userRepo,
				notificationsRepo,
			).execute({ slug, userId: "u-bob" });
		const cancel = () => membershipRepo.remove("u-bob", communityId);
		const recipients = () =>
			notificationsRepo._rows.map((row) => row.recipient);

		it("answers pending and notifies on the first request", async () => {
			expect(await ask()).toEqual({ status: "pending" });
			expect(recipients()).toEqual(["alice"]);
		});

		it("sends nothing more while the request is waiting", async () => {
			await ask();
			expect(await ask()).toEqual({ status: "pending" });
			expect(recipients()).toEqual(["alice"]);
		});

		it("sends nothing more after cancelling and asking again", async () => {
			await ask();
			await cancel();
			await ask();
			expect(recipients()).toEqual(["alice"]);
			expect(await membershipRepo.getStatus("u-bob", communityId)).toBe(
				"pending",
			);
		});

		it("notifies again once 7 days have passed", async () => {
			await ask();
			await cancel();
			notificationsRepo._rows[0].createdAt = new Date(Date.now() - 8 * DAY);
			await ask();
			expect(recipients()).toEqual(["alice", "alice"]);
		});

		it("still notifies for a request to another group", async () => {
			const beta = await communityRepo.create({
				slug: "beta",
				name: "Beta",
				description: "",
				createdBy: "u-alice",
			});
			await ask();
			await ask("beta");
			const about = notificationsRepo._rows.map((row) => row.resourceId);
			expect(about).toEqual([communityId, beta._id]);
		});

		it("notifies a leader who has not had the notice yet", async () => {
			await ask();
			await cancel();
			await membershipRepo.seedCreator("u-carol", communityId);
			await ask();
			expect(recipients()).toEqual(["alice", "carol"]);
		});

		it("answers approved to a participant, with no notice", async () => {
			await membershipRepo.seedCreator("u-bob", communityId);
			expect(await ask()).toEqual({ status: "approved" });
			expect(recipients()).toEqual([]);
		});
	});

	it("ApproveMember notifies the approved user only on first approval", async () => {
		await membershipRepo.createRequest("u-bob", communityId);

		const uc = new ApproveMemberUseCase(
			communityRepo,
			membershipRepo,
			followRepo,
			userRepo,
			notificationsRepo,
		);
		await uc.execute({
			slug: "alpha",
			actorId: "u-alice",
			targetUserId: "u-bob",
		});

		expect(notificationsRepo._rows).toHaveLength(1);
		const n = notificationsRepo._rows[0];
		expect(n.recipient).toBe("bob");
		expect(n.actor).toBe("alice");
		expect(n.type).toBe("community_join_approved");

		// Re-approving is a no-op upstream → no second notification.
		await uc.execute({
			slug: "alpha",
			actorId: "u-alice",
			targetUserId: "u-bob",
		});
		expect(notificationsRepo._rows).toHaveLength(1);
	});

	it("SetModerator notifies on promote, silent on demote", async () => {
		await membershipRepo.createRequest("u-bob", communityId);
		await membershipRepo.setStatus("u-bob", communityId, "approved");

		const uc = new SetModeratorUseCase(
			communityRepo,
			membershipRepo,
			userRepo,
			notificationsRepo,
		);
		await uc.execute({
			slug: "alpha",
			actorId: "u-alice",
			targetUserId: "u-bob",
			makeModerator: true,
		});
		expect(notificationsRepo._rows).toHaveLength(1);
		expect(notificationsRepo._rows[0].type).toBe("community_role_promoted");
		expect(notificationsRepo._rows[0].message).toBe(
			"Agora você ajuda a liderar o grupo Alpha.",
		);

		// Demote → no new notification (silent by design).
		await uc.execute({
			slug: "alpha",
			actorId: "u-alice",
			targetUserId: "u-bob",
			makeModerator: false,
		});
		expect(notificationsRepo._rows).toHaveLength(1);
	});

	it("tells whoever inherits a group that it is theirs to look after", async () => {
		await membershipRepo.createRequest("u-bob", communityId);
		await membershipRepo.setStatus("u-bob", communityId, "approved");

		await new HandOverOwnedCommunitiesUseCase(
			communityRepo,
			membershipRepo,
			followRepo,
			userRepo,
			notificationsRepo,
		).execute("u-alice");

		expect(notificationsRepo._rows.map((row) => row.message)).toEqual([
			"Você agora é responsável pelo grupo Alpha.",
		]);
	});
});

describe("DeleteCommunityUseCase", () => {
	let communityRepo: ReturnType<typeof makeCommunityRepo>;
	let membershipRepo: ReturnType<typeof makeMembershipRepo>;
	let followRepo: ReturnType<typeof makeFollowRepo>;
	let communityId: string;

	beforeEach(async () => {
		communityRepo = makeCommunityRepo();
		membershipRepo = makeMembershipRepo();
		followRepo = makeFollowRepo();
		const created = await communityRepo.create({
			slug: "alpha",
			name: "Alpha",
			description: "",
			createdBy: "u-alice",
		});
		communityId = created._id!;
	});

	it("throws when the community does not exist", async () => {
		const uc = new DeleteCommunityUseCase(
			communityRepo,
			membershipRepo,
			followRepo,
		);
		await expect(
			uc.execute({ slug: "ghost", actorId: "u-alice" }),
		).rejects.toThrow(/não encontrada/i);
	});

	it("forbids deletion by non-creators (even moderators)", async () => {
		// Promote bob to moderator.
		await membershipRepo.createRequest("u-bob", communityId);
		await membershipRepo.setStatus("u-bob", communityId, "approved");
		await membershipRepo.setRole("u-bob", communityId, "moderator");

		const uc = new DeleteCommunityUseCase(
			communityRepo,
			membershipRepo,
			followRepo,
		);
		await expect(
			uc.execute({ slug: "alpha", actorId: "u-bob" }),
		).rejects.toThrow(/criador/i);

		// Community still exists, rows untouched.
		expect(await communityRepo.findBySlug("alpha")).not.toBeNull();
		expect(
			await membershipRepo.listByStatus(communityId, "approved"),
		).toHaveLength(1);
	});

	it("cascades memberships + follows and removes the community", async () => {
		await membershipRepo.createRequest("u-bob", communityId);
		await membershipRepo.setStatus("u-bob", communityId, "approved");
		await membershipRepo.createRequest("u-carol", communityId);
		await followRepo.follow("u-bob", communityId);
		await followRepo.follow("u-dave", communityId);

		const uc = new DeleteCommunityUseCase(
			communityRepo,
			membershipRepo,
			followRepo,
		);
		const result = await uc.execute({
			slug: "alpha",
			actorId: "u-alice",
		});

		expect(result.removedMemberships).toBe(2);
		expect(result.removedFollows).toBe(2);
		expect(await communityRepo.findBySlug("alpha")).toBeNull();
		expect(
			await membershipRepo.listByStatus(communityId, "approved"),
		).toHaveLength(0);
		expect(await followRepo.countByCommunity(communityId)).toBe(0);
	});
});

describe("GetReadingGroupUseCase", () => {
	let communityRepo: ReturnType<typeof makeCommunityRepo>;
	let membershipRepo: ReturnType<typeof makeMembershipRepo>;
	let followRepo: ReturnType<typeof makeFollowRepo>;
	let useCase: GetReadingGroupUseCase;

	const usernames: Record<string, string> = {
		"u-alice": "alice",
		"u-bob": "bob",
		"u-carol": "carol",
	};

	beforeEach(async () => {
		communityRepo = makeCommunityRepo();
		membershipRepo = makeMembershipRepo();
		followRepo = makeFollowRepo();
		const { _id: communityId = "" } = await communityRepo.create({
			slug: "alpha",
			name: "Alpha",
			description: "",
			createdBy: "u-alice",
		});
		await membershipRepo.createRequest("u-alice", communityId);
		await membershipRepo.setStatus("u-alice", communityId, "approved");
		// Bob only asked to participate; Carol only follows.
		await membershipRepo.createRequest("u-bob", communityId);
		await followRepo.follow("u-carol", communityId);

		useCase = new GetReadingGroupUseCase(
			communityRepo,
			membershipRepo,
			followRepo,
			{
				...makeUserRepo({}),
				findManyByIds: (ids) =>
					Promise.resolve(
						ids.map((id) => ({
							...alice,
							_id: id,
							username: usernames[id],
						})),
					),
			},
		);
	});

	it("names the group and the usernames of its approved participants", async () => {
		const result = await useCase.execute({ slug: "alpha" });

		expect(result.group).toEqual({
			slug: "alpha",
			name: "Alpha",
			following: null,
			viewerIsMember: false,
		});
		expect([...result.usernames]).toEqual(["alice"]);
	});

	it("reads the slug whatever its case", async () => {
		const result = await useCase.execute({ slug: " ALPHA " });
		expect(result.group?.slug).toBe("alpha");
	});

	it("says whether the group is on the viewer's list", async () => {
		const result = await useCase.execute({
			slug: "alpha",
			viewerId: "u-carol",
		});
		expect(result.group?.following).toBe(true);
		expect(result.group?.viewerIsMember).toBe(false);
	});

	it("counts the viewer as a participant only once approved", async () => {
		const approved = await useCase.execute({
			slug: "alpha",
			viewerId: "u-alice",
		});
		const pending = await useCase.execute({
			slug: "alpha",
			viewerId: "u-bob",
		});

		expect(approved.group?.viewerIsMember).toBe(true);
		expect(pending.group?.viewerIsMember).toBe(false);
	});

	it.each(["ghost", "", "  ", null])(
		"has no group and nobody for %o",
		async (slug) => {
			const result = await useCase.execute({ slug, viewerId: "u-carol" });
			expect(result.group).toBeNull();
			expect(result.usernames.size).toBe(0);
		},
	);
});

describe("Asking to participate", () => {
	let communityRepo: ReturnType<typeof makeCommunityRepo>;
	let membershipRepo: ReturnType<typeof makeMembershipRepo>;
	let notificationsRepo: ReturnType<typeof makeNotificationsRepo>;
	let communityId: string;

	beforeEach(async () => {
		communityRepo = makeCommunityRepo();
		membershipRepo = makeMembershipRepo();
		notificationsRepo = makeNotificationsRepo();
		const created = await communityRepo.create({
			slug: "alpha",
			name: "Alpha",
			description: "",
			createdBy: "u-alice",
		});
		communityId = created._id ?? "";
		await membershipRepo.seedCreator("u-alice", communityId);
	});

	const askAs = (account: User | null) =>
		new RequestJoinCommunityUseCase(
			communityRepo,
			membershipRepo,
			{
				...makeUserRepoWithIds({ "u-alice": "alice", "u-bob": "bob" }),
				findById: () => Promise.resolve(account),
			},
			notificationsRepo,
		).execute({ slug: "alpha", userId: "u-bob" });

	const bob: User = { ...alice, _id: "u-bob", username: "bob" };

	it("needs a confirmed e-mail: no request and no notice without one", async () => {
		await expect(
			askAs({ ...bob, emailVerifiedAt: undefined }),
		).rejects.toMatchObject({ code: "EMAIL_NOT_VERIFIED" });

		expect(await membershipRepo.getStatus("u-bob", communityId)).toBeNull();
		expect(notificationsRepo._rows).toHaveLength(0);
	});

	it.each([
		["that does not exist", null],
		["that was disabled", { ...bob, disabledAt: new Date() }],
	])("takes no request from an account %s", async (_how, account) => {
		await expect(askAs(account)).rejects.toThrow("Actor not found");
		expect(await membershipRepo.getStatus("u-bob", communityId)).toBeNull();
	});
});

/** Marta created the group, Noemi helps lead it, Davi participates, Lia asked. */
async function seedLedGroup() {
	const communities = makeCommunityRepo();
	const memberships = makeMembershipRepo();
	const follows = makeFollowRepo();
	const created = await communities.create({
		slug: "alpha",
		name: "Alpha",
		description: "Leitura em grupo",
		createdBy: "u-marta",
	});
	const communityId = created._id ?? "";
	await memberships.seedCreator("u-marta", communityId);
	await memberships.seedCreator("u-noemi", communityId);
	await memberships.createRequest("u-davi", communityId);
	await memberships.setStatus("u-davi", communityId, "approved");
	await memberships.createRequest("u-lia", communityId);
	await communities.incrementMemberCount(communityId, 3);
	for (const id of ["u-marta", "u-noemi", "u-davi", "u-lia"]) {
		await follows.follow(id, communityId);
	}
	await communities.incrementFollowerCount(communityId, 4);
	return { communities, memberships, follows, communityId };
}

type LedGroup = Awaited<ReturnType<typeof seedLedGroup>>;

describe("Who leads and who can be led", () => {
	let group: LedGroup;

	beforeEach(async () => {
		group = await seedLedGroup();
	});

	const setRole = (targetUserId: string, makeModerator: boolean) =>
		new SetModeratorUseCase(group.communities, group.memberships).execute({
			slug: "alpha",
			actorId: "u-marta",
			targetUserId,
			makeModerator,
		});

	it.each([true, false])(
		"keeps the creator's own role as it is (makeModerator %s)",
		async (makeModerator) => {
			await expect(setRole("u-marta", makeModerator)).rejects.toThrow(
				/criador/i,
			);
			expect(
				await group.memberships.isModerator("u-marta", group.communityId),
			).toBe(true);
		},
	);

	it.each([
		["someone waiting for approval", "u-lia"],
		["someone who is not in the group", "u-rute"],
	])("gives no role to %s", async (_who, id) => {
		await expect(setRole(id, true)).rejects.toThrow(/não encontrada/i);
		expect(await group.memberships.isModerator(id, group.communityId)).toBe(
			false,
		);
	});

	it("lets the creator answer requests whatever their membership row", async () => {
		await group.memberships.remove("u-marta", group.communityId);
		const actor = { slug: "alpha", actorId: "u-marta" };
		const waiting = await new ListJoinRequestsUseCase(
			group.communities,
			group.memberships,
		).execute(actor);
		expect(waiting.map((row) => row.userId)).toEqual(["u-lia"]);

		await new ApproveMemberUseCase(
			group.communities,
			group.memberships,
		).execute({ ...actor, targetUserId: "u-lia" });
		expect(await group.memberships.getStatus("u-lia", group.communityId)).toBe(
			"approved",
		);
	});
});

describe("RemoveMemberUseCase", () => {
	let group: LedGroup;

	beforeEach(async () => {
		group = await seedLedGroup();
	});

	const remove = (
		actorId: string,
		targetUserId: string,
		actorIsSiteModerator = false,
	) =>
		new RemoveMemberUseCase(
			group.communities,
			group.memberships,
			group.follows,
		).execute({
			slug: "alpha",
			actorId,
			targetUserId,
			actorIsSiteModerator,
		});

	const counts = async () => {
		const found = await group.communities.findBySlug("alpha");
		return [found?.memberCount, found?.followerCount];
	};

	it.each([
		["the creator removes someone who helps lead", "u-marta", "u-noemi", false],
		["the creator removes a participant", "u-marta", "u-davi", false],
		["a helper removes a participant", "u-noemi", "u-davi", false],
		["a site moderator removes a helper", "u-rute", "u-noemi", true],
		["a site moderator removes a participant", "u-rute", "u-davi", true],
	])("%s", async (_case, actor, target, siteModerator) => {
		await remove(actor, target, siteModerator);

		expect(
			await group.memberships.getStatus(target, group.communityId),
		).toBeNull();
		expect(await group.follows.isFollowing(target, group.communityId)).toBe(
			false,
		);
		expect(await counts()).toEqual([2, 3]);
	});

	it("leaves the follower count alone for who was not following", async () => {
		await group.follows.unfollow("u-davi", group.communityId);
		await remove("u-marta", "u-davi");
		expect(await counts()).toEqual([2, 4]);
	});

	it.each([
		["a participant", "u-davi", "u-noemi", /moderador/i],
		["someone from outside", "u-rute", "u-davi", /moderador/i],
		["someone waiting", "u-lia", "u-davi", /moderador/i],
		["a helper, about themselves", "u-noemi", "u-noemi", /criador/i],
	])("refuses %s", async (_who, actor, target, message) => {
		await expect(remove(actor, target)).rejects.toThrow(message);
		expect(await group.memberships.getStatus(target, group.communityId)).toBe(
			"approved",
		);
		expect(await counts()).toEqual([3, 4]);
	});

	it("keeps one helper from removing another", async () => {
		await group.memberships.setRole("u-davi", group.communityId, "moderator");

		await expect(remove("u-noemi", "u-davi")).rejects.toThrow(/criador/i);
		expect(await counts()).toEqual([3, 4]);
	});

	it.each([
		["the creator", "u-marta", false],
		["a helper", "u-noemi", false],
		["a site moderator", "u-rute", true],
	])("never removes the creator, even for %s", async (_who, id, site) => {
		await expect(remove(id, "u-marta", site)).rejects.toThrow(
			CREATOR_STAYS_MESSAGE,
		);
		expect(await counts()).toEqual([3, 4]);
	});

	it.each([
		["someone waiting for approval", "u-lia"],
		["someone who is not in the group", "u-rute"],
	])("finds nothing to remove for %s", async (_who, target) => {
		await expect(remove("u-marta", target)).rejects.toThrow(/não encontrada/i);
		expect(await counts()).toEqual([3, 4]);
	});

	it("answers an unknown group as not found", async () => {
		const uc = new RemoveMemberUseCase(
			group.communities,
			group.memberships,
			group.follows,
		);
		await expect(
			uc.execute({
				slug: "ghost",
				actorId: "u-marta",
				targetUserId: "u-davi",
				actorIsSiteModerator: false,
			}),
		).rejects.toThrow(/não encontrada/i);
	});
});

describe("UpdateCommunityUseCase", () => {
	let group: LedGroup;

	beforeEach(async () => {
		group = await seedLedGroup();
	});

	const update = (
		actorId: string,
		changes: { name?: string; description?: string; slug?: string } = {},
		actorIsSiteModerator = false,
	) =>
		new UpdateCommunityUseCase(group.communities).execute({
			slug: changes.slug ?? "alpha",
			actorId,
			actorIsSiteModerator,
			name: changes.name ?? "Alpha nova",
			description: changes.description ?? "Outra descrição",
		});

	it.each([
		["the creator", "u-marta", false],
		["a site moderator", "u-rute", true],
	])("lets %s change name and description", async (_who, id, site) => {
		const updated = await update(
			id,
			{ name: "  Vigias  ", description: "  Cedo.  " },
			site,
		);

		expect(updated).toMatchObject({
			slug: "alpha",
			name: "Vigias",
			description: "Cedo.",
		});
		expect(await group.communities.findBySlug("alpha")).toMatchObject({
			name: "Vigias",
			description: "Cedo.",
		});
	});

	it.each([
		["a helper", "u-noemi"],
		["a participant", "u-davi"],
		["someone from outside", "u-rute"],
	])("refuses %s", async (_who, id) => {
		await expect(update(id)).rejects.toThrow(/criador/i);
		expect(await group.communities.findBySlug("alpha")).toMatchObject({
			name: "Alpha",
		});
	});

	it.each([
		["a name of one letter", { name: " a " }, "Invalid name"],
		["a name over 60", { name: "a".repeat(61) }, "Invalid name"],
		[
			"a description over 500",
			{ description: "a".repeat(501) },
			"Description too long",
		],
	])("refuses %s", async (_what, changes, message) => {
		await expect(update("u-marta", changes)).rejects.toThrow(message);
	});

	it("answers an unknown group as not found", async () => {
		await expect(update("u-marta", { slug: "ghost" })).rejects.toThrow(
			/não encontrada/i,
		);
	});
});
