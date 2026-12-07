import { describe, it, expect, vi } from "vitest";
import {
	SetModeratorUseCase,
	SetUserDisabledUseCase,
	DeleteUserUseCase,
	ListUsersForModerationUseCase,
	MarkTutorialCompletedUseCase,
	UpdateUsernameUseCase,
	ANONYMIZED_USERNAME,
	DELETED_USER_ID,
	DeletionIncompleteError,
	FinishPendingDeletionsUseCase,
	FinishPendingRenamesUseCase,
} from "./UserUseCases";
import {
	makeCommunityRepo,
	makeFollowRepo,
	makeMembershipRepo,
} from "./__fakes__/communityRepos";
import type { IUserRepository } from "@/domain/repositories/IUserRepository";
import type { ICommentRepository } from "@/domain/repositories/ICommentRepository";
import type { ICommentLikeRepository } from "@/domain/repositories/ICommentLikeRepository";
import type { IDiscussionLikeRepository } from "@/domain/repositories/IDiscussionLikeRepository";
import type { ICommentReportRepository } from "@/domain/repositories/ICommentReportRepository";
import type { IDiscussionRepository } from "@/domain/repositories/IDiscussionRepository";
import type { IDiscussionAnswerRepository } from "@/domain/repositories/IDiscussionAnswerRepository";
import type { INotificationRepository } from "@/domain/repositories/INotificationRepository";
import type { IFollowRepository } from "@/domain/repositories/IFollowRepository";
import type { IUserChapterReadRepository } from "@/domain/repositories/IUserChapterReadRepository";
import type { IReadingSessionRepository } from "@/domain/repositories/IReadingSessionRepository";
import type { IReadingReminderPreferenceRepository } from "@/domain/repositories/IReadingReminderPreferenceRepository";
import type { IPushSubscriptionRepository } from "@/domain/repositories/IPushSubscriptionRepository";
import type { IEmailVerificationTokenRepository } from "@/domain/repositories/IEmailVerificationTokenRepository";
import type { IPasswordResetTokenRepository } from "@/domain/repositories/IPasswordResetTokenRepository";
import type { IAccountErasureRepository } from "@/domain/repositories/IAccountErasureRepository";
import type { User } from "@/domain/entities/User";

function fakeUser(overrides: Partial<User> = {}): User {
	return {
		_id: "u1",
		email: "alice@example.com",
		username: "alice",
		password: "$2b$12$hash",
		moderator: false,
		...overrides,
	};
}

describe("SetModeratorUseCase", () => {
	it("delegates to repo.update with the new moderator flag and returns the result", async () => {
		const update = vi.fn().mockResolvedValue(fakeUser({ moderator: true }));
		const repo = { update } as unknown as IUserRepository;
		const useCase = new SetModeratorUseCase(repo);

		const result = await useCase.execute("alice@example.com", true);

		expect(update).toHaveBeenCalledWith("alice@example.com", {
			moderator: true,
		});
		expect(result.moderator).toBe(true);
	});

	it("can demote a moderator", async () => {
		const update = vi.fn().mockResolvedValue(fakeUser({ moderator: false }));
		const repo = { update } as unknown as IUserRepository;
		const useCase = new SetModeratorUseCase(repo);

		const result = await useCase.execute("alice@example.com", false);

		expect(update).toHaveBeenCalledWith("alice@example.com", {
			moderator: false,
		});
		expect(result.moderator).toBe(false);
	});

	it("throws 'User not found' when the email does not exist", async () => {
		const update = vi.fn().mockResolvedValue(null);
		const repo = { update } as unknown as IUserRepository;
		const useCase = new SetModeratorUseCase(repo);

		await expect(useCase.execute("ghost@example.com", true)).rejects.toThrow(
			"User not found",
		);
	});
});

describe("SetUserDisabledUseCase", () => {
	it("disables the account and cascade-hides the user's comments", async () => {
		const setDisabled = vi.fn().mockResolvedValue(
			fakeUser({
				username: "alice",
				disabledAt: new Date(),
				disabledBy: "mod-jane",
			}),
		);
		const userRepo = { setDisabled } as unknown as IUserRepository;
		const hideAllByUsername = vi.fn().mockResolvedValue(3);
		const unhideAllByUsernameCascade = vi.fn().mockResolvedValue(0);
		const commentRepo = {
			hideAllByUsername,
			unhideAllByUsernameCascade,
		} as unknown as ICommentRepository;

		const result = await new SetUserDisabledUseCase(
			userRepo,
			commentRepo,
		).execute("alice@example.com", true, "mod-jane");

		expect(setDisabled).toHaveBeenCalledWith(
			"alice@example.com",
			true,
			"mod-jane",
		);
		expect(hideAllByUsername).toHaveBeenCalledWith("alice", "mod-jane");
		expect(unhideAllByUsernameCascade).not.toHaveBeenCalled();
		expect(result.disabledAt).toBeInstanceOf(Date);
	});

	it("re-enables the account and un-hides only the cascade-hidden comments", async () => {
		const setDisabled = vi
			.fn()
			.mockResolvedValue(fakeUser({ username: "alice" }));
		const userRepo = { setDisabled } as unknown as IUserRepository;
		const hideAllByUsername = vi.fn().mockResolvedValue(0);
		const unhideAllByUsernameCascade = vi.fn().mockResolvedValue(3);
		const commentRepo = {
			hideAllByUsername,
			unhideAllByUsernameCascade,
		} as unknown as ICommentRepository;

		await new SetUserDisabledUseCase(userRepo, commentRepo).execute(
			"alice@example.com",
			false,
			"mod-jane",
		);

		// `by` is null on re-enable — there is no "disabled by" to record.
		expect(setDisabled).toHaveBeenCalledWith("alice@example.com", false, null);
		expect(unhideAllByUsernameCascade).toHaveBeenCalledWith("alice");
		expect(hideAllByUsername).not.toHaveBeenCalled();
	});

	it("throws 'User not found' when the email does not exist", async () => {
		const setDisabled = vi.fn().mockResolvedValue(null);
		const userRepo = { setDisabled } as unknown as IUserRepository;
		const commentRepo = {
			hideAllByUsername: vi.fn(),
			unhideAllByUsernameCascade: vi.fn(),
		} as unknown as ICommentRepository;

		await expect(
			new SetUserDisabledUseCase(userRepo, commentRepo).execute(
				"ghost@example.com",
				true,
				"mod",
			),
		).rejects.toThrow("User not found");
	});
});

describe("ListUsersForModerationUseCase", () => {
	it("delegates to repo.findForModeration with the provided opts", async () => {
		const items = [
			{
				_id: "u1",
				username: "alice",
				email: "alice@example.com",
				moderator: false,
				createdAt: new Date("2026-05-20T12:00:00Z"),
			},
		];
		const cursor = { createdAt: new Date("2026-05-19T00:00:00Z"), id: "u0" };
		const findForModeration = vi.fn().mockResolvedValue({
			items,
			nextCursor: null,
		});
		const repo = { findForModeration } as unknown as IUserRepository;
		const useCase = new ListUsersForModerationUseCase(repo);

		const result = await useCase.execute({ q: "ali", cursor, limit: 20 });

		expect(findForModeration).toHaveBeenCalledWith({
			q: "ali",
			cursor,
			limit: 20,
		});
		expect(result.items).toEqual(items);
		expect(result.nextCursor).toBeNull();
	});

	it("returns the repo's nextCursor unchanged when more pages remain", async () => {
		const nextCursor = {
			createdAt: new Date("2026-05-18T10:00:00Z"),
			id: "u9",
		};
		const findForModeration = vi.fn().mockResolvedValue({
			items: [],
			nextCursor,
		});
		const repo = { findForModeration } as unknown as IUserRepository;
		const useCase = new ListUsersForModerationUseCase(repo);

		const result = await useCase.execute({ limit: 5 });

		expect(result.nextCursor).toEqual(nextCursor);
	});
});

describe("DeleteUserUseCase", () => {
	type Harness = ReturnType<typeof makeHarness>;

	/**
	 * Stateful user + community repos (so counters and hand-over are real)
	 * and recording mocks for every other collection the cascade touches.
	 */
	function makeHarness(users: User[] = [fakeUser()]) {
		const byId = new Map(users.map((u) => [u._id ?? "", { ...u }]));
		const order: string[] = [];
		const track =
			<T>(name: string, value?: T) =>
			() => {
				order.push(name);
				return Promise.resolve(value);
			};

		const user = {
			findByEmail: vi.fn((email: string) =>
				Promise.resolve(
					[...byId.values()].find((u) => u.email === email) ?? null,
				),
			),
			findManyByIds: vi.fn((ids: string[]) =>
				Promise.resolve(
					ids.map((id) => byId.get(id)).filter((u): u is User => Boolean(u)),
				),
			),
			beginDeletion: vi.fn(
				(
					id: string,
					snap: { communityIds: string[]; discussionIds: string[] },
				) => {
					order.push("beginDeletion");
					const account = byId.get(id);
					if (!account) return Promise.resolve(null);
					const prev = account.deletion ?? {
						requestedAt: new Date(),
						communityIds: [],
						discussionIds: [],
					};
					account.deletion = {
						requestedAt: prev.requestedAt,
						communityIds: [
							...new Set([...prev.communityIds, ...snap.communityIds]),
						],
						discussionIds: [
							...new Set([...prev.discussionIds, ...snap.discussionIds]),
						],
					};
					return Promise.resolve(account.deletion);
				},
			),
			deleteById: vi.fn((id: string) => {
				order.push("deleteById");
				return Promise.resolve(byId.delete(id));
			}),
			replaceDisabledBy: vi.fn(track("replaceDisabledBy", 0)),
		};

		const community = makeCommunityRepo();
		const communityMembership = makeMembershipRepo();
		const communityFollow = makeFollowRepo();

		// Remaining discussion likes after the user's are gone, per discussion.
		const remainingLikes = new Map<string, number>();
		const discussionLike = {
			findLikedDiscussionIds: vi.fn(() => Promise.resolve([] as string[])),
			deleteAllByUser: vi.fn(track("discussionLike.deleteAllByUser", 0)),
			countByTargets: vi.fn((_type: string, ids: string[]) =>
				Promise.resolve(
					new Map(
						ids
							.filter((id) => remainingLikes.has(id))
							.map((id) => [id, remainingLikes.get(id) ?? 0]),
					),
				),
			),
		};

		const repos = {
			user: user as unknown as IUserRepository,
			comment: {
				anonymizeByUsername: vi.fn(track("comment.anonymizeByUsername", 0)),
				replaceModeratorRefs: vi.fn(track("comment.replaceModeratorRefs", 0)),
				forgetVerifiedTexts: vi.fn(track("comment.forgetVerifiedTexts", 0)),
			} as unknown as ICommentRepository,
			commentLike: {
				deleteAllByUser: vi.fn(track("commentLike.deleteAllByUser", 0)),
			} as unknown as ICommentLikeRepository,
			commentReport: {
				deleteAllByUser: vi.fn(track("commentReport.deleteAllByUser", 0)),
			} as unknown as ICommentReportRepository,
			discussion: {
				anonymizeByUsername: vi.fn(track("discussion.anonymizeByUsername", 0)),
				setLikeCounts: vi.fn(track("discussion.setLikeCounts")),
			} as unknown as IDiscussionRepository,
			discussionLike: discussionLike as unknown as IDiscussionLikeRepository,
			discussionAnswer: {
				detachUser: vi.fn(track("discussionAnswer.detachUser", 0)),
			} as unknown as IDiscussionAnswerRepository,
			notification: {
				deleteForUser: vi.fn(track("notification.deleteForUser", 0)),
				create: vi.fn((n: unknown) => Promise.resolve(n)),
			} as unknown as INotificationRepository,
			community,
			communityMembership,
			communityFollow,
			follow: {
				removeAllForUser: vi.fn(track("follow.removeAllForUser", 0)),
			} as unknown as IFollowRepository,
			chapterRead: {
				deleteAllByUser: vi.fn(track("chapterRead.deleteAllByUser", 0)),
			} as unknown as IUserChapterReadRepository,
			readingSession: {
				deleteAllByUser: vi.fn(track("readingSession.deleteAllByUser", 0)),
			} as unknown as IReadingSessionRepository,
			readingReminder: {
				deleteByUsername: vi.fn(track("readingReminder.deleteByUsername")),
			} as unknown as IReadingReminderPreferenceRepository,
			pushSubscription: {
				deleteAllByUsername: vi.fn(
					track("pushSubscription.deleteAllByUsername", 0),
				),
			} as unknown as IPushSubscriptionRepository,
			emailVerificationToken: {
				deleteByUserId: vi.fn(track("emailVerificationToken.deleteByUserId")),
			} as unknown as IEmailVerificationTokenRepository,
			passwordResetToken: {
				deleteByUserId: vi.fn(track("passwordResetToken.deleteByUserId")),
			} as unknown as IPasswordResetTokenRepository,
			erasures: {
				record: vi.fn(track("erasures.record")),
			} as unknown as IAccountErasureRepository,
		};

		// Record every community write too, so ordering assertions cover the
		// hand-over step as well as the cascade.
		for (const name of ["setCreatedBy", "deleteById", "setCounters"] as const) {
			const original = community[name].bind(community) as (
				...a: unknown[]
			) => unknown;
			(community as unknown as Record<string, unknown>)[name] = (
				...a: unknown[]
			) => {
				order.push(`community.${name}`);
				return original(...a);
			};
		}
		const seedCreator =
			communityMembership.seedCreator.bind(communityMembership);
		communityMembership.seedCreator = (u, c) => {
			order.push("communityMembership.seedCreator");
			return seedCreator(u, c);
		};
		const onMarked = vi.fn((id: string) => order.push(`onMarked:${id}`));

		return {
			repos,
			useCase: new DeleteUserUseCase(repos, { onMarked }),
			onMarked,
			users: byId,
			user,
			discussionLike,
			remainingLikes,
			order,
		};
	}

	/** Create a community in the harness and seed its join rows + counters. */
	async function seedCommunity(
		harness: Harness,
		slug: string,
		createdBy: string,
		members: Array<{
			userId: string;
			status?: "pending" | "approved";
			role?: "member" | "moderator";
			follows?: boolean;
		}>,
	) {
		const created = await harness.repos.community.create({
			slug,
			name: slug,
			description: "",
			createdBy,
		});
		const communityId = created._id ?? "";
		for (const member of members) {
			harness.repos.communityMembership._rows.set(
				`${member.userId}::${communityId}`,
				{
					status: member.status ?? "approved",
					role: member.role ?? "member",
				},
			);
			if (member.follows)
				await harness.repos.communityFollow.follow(member.userId, communityId);
		}
		await harness.repos.community.setCounters(communityId, {
			memberCount:
				await harness.repos.communityMembership.countApproved(communityId),
			followerCount:
				await harness.repos.communityFollow.countByCommunity(communityId),
		});
		return communityId;
	}

	const alice = () =>
		fakeUser({ _id: "u1", email: "alice@example.com", username: "alice" });
	const bob = () =>
		fakeUser({ _id: "u2", email: "bob@example.com", username: "bob" });
	const carol = () =>
		fakeUser({ _id: "u3", email: "carol@example.com", username: "carol" });

	it("allows a moderator to delete any user", async () => {
		const harness = makeHarness([
			alice(),
			fakeUser({ _id: "m1", email: "mod@example.com" }),
		]);

		const result = await harness.useCase.execute(
			"mod@example.com",
			"alice@example.com",
			true,
		);

		expect(result).toEqual({ userId: "u1" });
		expect(harness.user.deleteById).toHaveBeenCalledWith("u1");
		expect(harness.users.has("u1")).toBe(false);
	});

	it("allows a regular user to delete only themselves", async () => {
		const harness = makeHarness([alice()]);

		await harness.useCase.execute(
			"alice@example.com",
			"alice@example.com",
			false,
		);

		expect(harness.user.deleteById).toHaveBeenCalledWith("u1");
	});

	it("throws Unauthorized when a non-moderator targets another user", async () => {
		const harness = makeHarness([alice(), bob()]);

		await expect(
			harness.useCase.execute("bob@example.com", "alice@example.com", false),
		).rejects.toThrow("Unauthorized");
		expect(harness.user.beginDeletion).not.toHaveBeenCalled();
		expect(harness.user.deleteById).not.toHaveBeenCalled();
	});

	it("throws User not found for an unknown account", async () => {
		const harness = makeHarness([]);

		await expect(
			harness.useCase.execute("ghost@example.com", "ghost@example.com", false),
		).rejects.toThrow("User not found");
		expect(harness.user.deleteById).not.toHaveBeenCalled();
	});

	it("removes or anonymizes every record keyed to the user (LGPD cascade)", async () => {
		const harness = makeHarness([alice()]);
		const repos = harness.repos;

		await harness.useCase.execute(
			"alice@example.com",
			"alice@example.com",
			false,
		);

		expect(repos.comment.anonymizeByUsername).toHaveBeenCalledWith(
			"alice",
			ANONYMIZED_USERNAME,
		);
		expect(repos.comment.replaceModeratorRefs).toHaveBeenCalledWith(
			"alice",
			ANONYMIZED_USERNAME,
		);
		expect(repos.discussion.anonymizeByUsername).toHaveBeenCalledWith(
			"alice",
			ANONYMIZED_USERNAME,
		);
		expect(repos.discussionAnswer.detachUser).toHaveBeenCalledWith("u1", {
			username: ANONYMIZED_USERNAME,
			userId: DELETED_USER_ID,
		});
		expect(repos.user.replaceDisabledBy).toHaveBeenCalledWith(
			"alice",
			ANONYMIZED_USERNAME,
		);
		expect(repos.notification.deleteForUser).toHaveBeenCalledWith("alice");
		expect(repos.commentLike.deleteAllByUser).toHaveBeenCalledWith("u1");
		expect(repos.commentReport.deleteAllByUser).toHaveBeenCalledWith("u1");
		expect(repos.discussionLike.deleteAllByUser).toHaveBeenCalledWith("u1");
		expect(repos.follow.removeAllForUser).toHaveBeenCalledWith("u1");
		expect(repos.chapterRead.deleteAllByUser).toHaveBeenCalledWith("u1");
		expect(repos.readingSession.deleteAllByUser).toHaveBeenCalledWith("u1");
		expect(repos.emailVerificationToken.deleteByUserId).toHaveBeenCalledWith(
			"u1",
		);
		expect(repos.passwordResetToken.deleteByUserId).toHaveBeenCalledWith("u1");
		expect(repos.readingReminder.deleteByUsername).toHaveBeenCalledWith(
			"alice",
		);
		expect(repos.pushSubscription.deleteAllByUsername).toHaveBeenCalledWith(
			"alice",
		);
	});

	it("also cleans the old slug of a rename that never finished", async () => {
		const harness = makeHarness([
			fakeUser({ username: "alice-2", renameFrom: "alice" }),
		]);
		const repos = harness.repos;

		await harness.useCase.execute(
			"alice@example.com",
			"alice@example.com",
			false,
		);

		for (const slug of ["alice-2", "alice"]) {
			expect(repos.comment.anonymizeByUsername).toHaveBeenCalledWith(
				slug,
				ANONYMIZED_USERNAME,
			);
			expect(repos.discussion.anonymizeByUsername).toHaveBeenCalledWith(
				slug,
				ANONYMIZED_USERNAME,
			);
			expect(repos.notification.deleteForUser).toHaveBeenCalledWith(slug);
			expect(repos.pushSubscription.deleteAllByUsername).toHaveBeenCalledWith(
				slug,
			);
			expect(repos.readingReminder.deleteByUsername).toHaveBeenCalledWith(slug);
			expect(repos.comment.forgetVerifiedTexts).toHaveBeenCalledWith(slug);
		}
	});

	it("erases the kept verified texts while the comments can still be found by the author's name", async () => {
		const harness = makeHarness([alice()]);

		await harness.useCase.execute(
			"alice@example.com",
			"alice@example.com",
			false,
		);

		expect(harness.repos.comment.forgetVerifiedTexts).toHaveBeenCalledWith(
			"alice",
		);
		const erased = harness.order.indexOf("comment.forgetVerifiedTexts");
		expect(erased).toBeGreaterThanOrEqual(0);
		expect(erased).toBeLessThan(
			harness.order.indexOf("comment.anonymizeByUsername"),
		);
	});

	it("has already erased the kept verified texts when a later step fails", async () => {
		const harness = makeHarness([alice()]);
		vi.mocked(harness.repos.commentLike.deleteAllByUser).mockRejectedValueOnce(
			new Error("connection reset"),
		);

		await expect(
			harness.useCase.execute("alice@example.com", "alice@example.com", false),
		).rejects.toThrow(DeletionIncompleteError);

		expect(harness.repos.comment.forgetVerifiedTexts).toHaveBeenCalledWith(
			"alice",
		);
	});

	it("marks the deletion (and drops sessions) before touching any record and deletes the user last", async () => {
		const harness = makeHarness([alice(), bob()]);
		await seedCommunity(harness, "owned", "u1", [
			{ userId: "u1", role: "moderator" },
			{ userId: "u2" },
		]);
		harness.order.length = 0; // ignore the seeding writes

		await harness.useCase.execute(
			"alice@example.com",
			"alice@example.com",
			false,
		);

		expect(harness.order.slice(0, 2)).toEqual(["beginDeletion", "onMarked:u1"]);
		expect(harness.order).toContain("community.setCreatedBy");
		expect(harness.order).toContain("communityMembership.seedCreator");
		expect(harness.order[harness.order.length - 1]).toBe("deleteById");
		expect(harness.order.length).toBeGreaterThan(10);
	});

	it("records the erasure tombstone (id + requestedAt) once marked, before anything is removed", async () => {
		const harness = makeHarness([alice(), bob()]);
		await seedCommunity(harness, "owned", "u1", [
			{ userId: "u1", role: "moderator" },
			{ userId: "u2" },
		]);
		harness.order.length = 0;

		await harness.useCase.execute(
			"alice@example.com",
			"alice@example.com",
			false,
		);

		const snapshot = await harness.user.beginDeletion.mock.results[1].value;
		expect(harness.repos.erasures.record).toHaveBeenCalledTimes(1);
		expect(harness.repos.erasures.record).toHaveBeenCalledWith(
			"u1",
			snapshot?.requestedAt,
		);
		const at = harness.order.indexOf("erasures.record");
		// Only the marking (and the snapshot merge) precede it: no hand-over,
		// removal or anonymization ran before the tombstone was stored.
		expect(harness.order.slice(0, at)).toEqual([
			"beginDeletion",
			"onMarked:u1",
			"beginDeletion",
		]);
		expect(at).toBeLessThan(harness.order.indexOf("community.setCreatedBy"));
		expect(at).toBeLessThan(harness.order.indexOf("deleteById"));
	});

	it("a retried deletion records the tombstone again under the original requestedAt", async () => {
		const requestedAt = new Date("2026-10-01T10:00:00Z");
		const harness = makeHarness([
			fakeUser({
				deletion: { requestedAt, communityIds: [], discussionIds: [] },
			}),
		]);

		await harness.useCase.execute(
			"alice@example.com",
			"alice@example.com",
			false,
		);

		expect(harness.repos.erasures.record).toHaveBeenCalledWith(
			"u1",
			requestedAt,
		);
		expect(harness.users.has("u1")).toBe(false);
	});

	it("keeps the account (DeletionIncompleteError) when the tombstone can't be written, and a retry finishes", async () => {
		const harness = makeHarness([alice()]);
		vi.mocked(harness.repos.erasures.record).mockRejectedValueOnce(
			new Error("Atlas timeout"),
		);

		const failure = await harness.useCase
			.execute("alice@example.com", "alice@example.com", false)
			.catch((e: unknown) => e);

		expect(failure).toBeInstanceOf(DeletionIncompleteError);
		expect((failure as Error).cause).toEqual(new Error("Atlas timeout"));
		expect(harness.users.get("u1")?.deletion).toBeDefined();
		expect(harness.user.deleteById).not.toHaveBeenCalled();
		expect(harness.repos.commentLike.deleteAllByUser).not.toHaveBeenCalled();
		expect(harness.repos.comment.anonymizeByUsername).not.toHaveBeenCalled();

		// The account-maintenance cron's retry writes it and completes.
		await harness.useCase.execute(
			"alice@example.com",
			"alice@example.com",
			false,
		);

		expect(harness.repos.erasures.record).toHaveBeenCalledTimes(2);
		expect(harness.users.has("u1")).toBe(false);
	});

	it("recomputes community counters: approved and follow rows drop, pending ones leave memberCount alone", async () => {
		const harness = makeHarness([alice(), bob()]);
		const owner = "u-owner";
		const approvedIn = await seedCommunity(harness, "approved-in", owner, [
			{ userId: owner, role: "moderator", follows: true },
			{ userId: "u1", follows: true },
			{ userId: "u2" },
		]);
		const pendingIn = await seedCommunity(harness, "pending-in", owner, [
			{ userId: owner, role: "moderator" },
			{ userId: "u1", status: "pending" },
		]);
		const followsOnly = await seedCommunity(harness, "follows-only", owner, [
			{ userId: owner, role: "moderator", follows: true },
		]);
		await harness.repos.communityFollow.follow("u1", followsOnly);
		await harness.repos.community.setCounters(followsOnly, {
			memberCount: 1,
			followerCount: 2,
		});

		await harness.useCase.execute(
			"alice@example.com",
			"alice@example.com",
			false,
		);

		const get = (id: string) => harness.repos.community._items.get(id);
		expect(get(approvedIn)).toMatchObject({ memberCount: 2, followerCount: 1 });
		expect(get(pendingIn)).toMatchObject({ memberCount: 1, followerCount: 0 });
		expect(get(followsOnly)).toMatchObject({
			memberCount: 1,
			followerCount: 1,
		});
		expect(await harness.repos.communityMembership.listForUser("u1")).toEqual(
			[],
		);
		expect(
			await harness.repos.communityFollow.followedCommunityIds("u1"),
		).toEqual([]);
	});

	it("hands a created community to the senior approved moderator over older members", async () => {
		const harness = makeHarness([alice(), bob(), carol()]);
		const id = await seedCommunity(harness, "owned", "u1", [
			{ userId: "u1", role: "moderator", follows: true },
			{ userId: "u3" }, // carol: approved member, joined first
			{ userId: "u2", role: "moderator" }, // bob: approved moderator
		]);

		await harness.useCase.execute(
			"alice@example.com",
			"alice@example.com",
			false,
		);

		const community = harness.repos.community._items.get(id);
		expect(community?.createdBy).toBe("u2");
		expect(community?.memberCount).toBe(2);
		expect(await harness.repos.communityMembership.isModerator("u2", id)).toBe(
			true,
		);
		expect(harness.repos.notification.create).toHaveBeenCalledWith(
			expect.objectContaining({ recipient: "bob", resourceId: id }),
		);
	});

	it("hands over to an approved member when there's no other moderator, skipping deleted accounts", async () => {
		const harness = makeHarness([alice(), carol()]);
		const id = await seedCommunity(harness, "owned", "u1", [
			{ userId: "u1", role: "moderator" },
			{ userId: "u-gone", role: "moderator" }, // account no longer exists
			{ userId: "u3" },
		]);

		await harness.useCase.execute(
			"alice@example.com",
			"alice@example.com",
			false,
		);

		expect(harness.repos.community._items.get(id)?.createdBy).toBe("u3");
		expect(await harness.repos.communityMembership.isModerator("u3", id)).toBe(
			true,
		);
	});

	it("deletes a created community nobody else can take over, with its pending requests and follows", async () => {
		const harness = makeHarness([alice(), bob()]);
		const id = await seedCommunity(harness, "solo", "u1", [
			{ userId: "u1", role: "moderator", follows: true },
			{ userId: "u2", status: "pending", follows: true },
		]);

		await harness.useCase.execute(
			"alice@example.com",
			"alice@example.com",
			false,
		);

		expect(harness.repos.community._items.has(id)).toBe(false);
		expect(harness.repos.communityMembership._rows.size).toBe(0);
		expect(await harness.repos.communityFollow.countByCommunity(id)).toBe(0);
	});

	it("recomputes the likeCount of every discussion the user had liked", async () => {
		const harness = makeHarness([alice()]);
		harness.discussionLike.findLikedDiscussionIds.mockResolvedValue([
			"d1",
			"d2",
		]);
		harness.remainingLikes.set("d1", 3);

		await harness.useCase.execute(
			"alice@example.com",
			"alice@example.com",
			false,
		);

		expect(harness.discussionLike.countByTargets).toHaveBeenCalledWith(
			"discussion",
			["d1", "d2"],
		);
		expect(harness.repos.discussion.setLikeCounts).toHaveBeenCalledWith(
			new Map([
				["d1", 3],
				["d2", 0],
			]),
		);
	});

	it("never hands a community to a disabled account or one being deleted", async () => {
		const disabledMod = fakeUser({
			_id: "u2",
			email: "bob@example.com",
			username: "bob",
			disabledAt: new Date(),
		});
		const deletingMod = fakeUser({
			_id: "u4",
			email: "dan@example.com",
			username: "dan",
			deletion: {
				requestedAt: new Date(),
				communityIds: [],
				discussionIds: [],
			},
		});
		const harness = makeHarness([alice(), disabledMod, carol(), deletingMod]);
		const id = await seedCommunity(harness, "owned", "u1", [
			{ userId: "u1", role: "moderator" },
			{ userId: "u2", role: "moderator" },
			{ userId: "u4", role: "moderator" },
			{ userId: "u3" },
		]);

		await harness.useCase.execute(
			"alice@example.com",
			"alice@example.com",
			false,
		);

		expect(harness.repos.community._items.get(id)?.createdBy).toBe("u3");
	});

	it("finishes on retry after a partial failure without double-counting", async () => {
		const harness = makeHarness([alice(), bob()]);
		const id = await seedCommunity(harness, "shared", "u2", [
			{ userId: "u2", role: "moderator", follows: true },
			{ userId: "u1", follows: true },
		]);
		harness.discussionLike.findLikedDiscussionIds.mockResolvedValueOnce(["d1"]);
		harness.remainingLikes.set("d1", 4);
		vi.mocked(harness.repos.comment.anonymizeByUsername).mockRejectedValueOnce(
			new Error("Atlas timeout"),
		);

		const failure = await harness.useCase
			.execute("alice@example.com", "alice@example.com", false)
			.catch((e: unknown) => e);
		expect(failure).toBeInstanceOf(DeletionIncompleteError);
		expect((failure as DeletionIncompleteError).userId).toBe("u1");
		expect((failure as Error).cause).toEqual(new Error("Atlas timeout"));
		// The account survives, flagged, with the snapshot to finish from —
		// even though alice's membership and follow rows are already gone.
		expect(harness.users.get("u1")?.deletion?.communityIds).toEqual([id]);
		expect(await harness.repos.communityMembership.listForUser("u1")).toEqual(
			[],
		);

		// The retry no longer sees those rows (or the like) but still repairs
		// the counters from the stored snapshot, exactly once.
		await harness.useCase.execute(
			"alice@example.com",
			"alice@example.com",
			false,
		);

		expect(harness.repos.community._items.get(id)).toMatchObject({
			memberCount: 1,
			followerCount: 1,
		});
		expect(harness.repos.discussion.setLikeCounts).toHaveBeenLastCalledWith(
			new Map([["d1", 4]]),
		);
		expect(harness.users.has("u1")).toBe(false);
	});
});

describe("FinishPendingDeletionsUseCase", () => {
	it("resumes deletions past the grace period, oldest first, and keeps going after a failure", async () => {
		const now = new Date("2026-10-15T12:00:00Z");
		const findPendingDeletions = vi.fn(() =>
			Promise.resolve([
				fakeUser({ _id: "u1", email: "a@example.com" }),
				fakeUser({ _id: "u2", email: "b@example.com" }),
			]),
		);
		const execute = vi.fn((_req: string, target: string) =>
			target === "a@example.com"
				? Promise.reject(new DeletionIncompleteError("u1", new Error("x")))
				: Promise.resolve({ userId: "u2" }),
		);

		const result = await new FinishPendingDeletionsUseCase(
			{ findPendingDeletions } as unknown as IUserRepository,
			{ execute } as unknown as DeleteUserUseCase,
		).execute({ now, graceMs: 5 * 60_000, limit: 10 });

		expect(findPendingDeletions).toHaveBeenCalledWith(
			new Date("2026-10-15T11:55:00Z"),
			10,
		);
		// Self-deletion on the account's behalf: requestor == target.
		expect(execute).toHaveBeenCalledWith(
			"a@example.com",
			"a@example.com",
			false,
		);
		expect(result).toEqual({
			finished: ["u2"],
			failed: [{ userId: "u1", error: "x" }],
		});
	});
});

describe("FinishPendingRenamesUseCase", () => {
	it("re-runs each pending rename towards the account's current slug", async () => {
		const findPendingRenames = vi.fn(() =>
			Promise.resolve([
				fakeUser({
					_id: "u1",
					email: "a@example.com",
					username: "ana-2",
					renameFrom: "ana",
				}),
				fakeUser({
					_id: "u2",
					email: "b@example.com",
					username: "bia-2",
					renameFrom: "bia",
				}),
			]),
		);
		const execute = vi.fn((email: string) =>
			email === "b@example.com"
				? Promise.reject(new Error("Atlas timeout"))
				: Promise.resolve(fakeUser()),
		);

		const result = await new FinishPendingRenamesUseCase(
			{ findPendingRenames } as unknown as IUserRepository,
			{ execute } as unknown as UpdateUsernameUseCase,
		).execute({ limit: 10 });

		expect(findPendingRenames).toHaveBeenCalledWith(10);
		// Same target: the use case only finishes the pending cascade.
		expect(execute).toHaveBeenCalledWith("a@example.com", "ana-2");
		expect(result).toEqual({
			finished: ["u1"],
			failed: [{ userId: "u2", error: "Atlas timeout" }],
		});
	});
});

describe("MarkTutorialCompletedUseCase", () => {
	it("delegates the email and tutorial name to the repo", async () => {
		const markTutorialCompleted = vi.fn(() => Promise.resolve());
		const repo = { markTutorialCompleted } as unknown as IUserRepository;
		const useCase = new MarkTutorialCompletedUseCase(repo);

		await useCase.execute("alice@example.com", "chapter-v1");

		expect(markTutorialCompleted).toHaveBeenCalledWith(
			"alice@example.com",
			"chapter-v1",
		);
	});

	it("is idempotent — repeated calls just delegate again (repo enforces $addToSet)", async () => {
		const markTutorialCompleted = vi.fn(() => Promise.resolve());
		const repo = { markTutorialCompleted } as unknown as IUserRepository;
		const useCase = new MarkTutorialCompletedUseCase(repo);

		await useCase.execute("alice@example.com", "chapter-v1");
		await useCase.execute("alice@example.com", "chapter-v1");

		expect(markTutorialCompleted).toHaveBeenCalledTimes(2);
	});

	it("rejects empty/non-string tutorial names without touching the repo", async () => {
		const markTutorialCompleted = vi.fn();
		const repo = { markTutorialCompleted } as unknown as IUserRepository;
		const useCase = new MarkTutorialCompletedUseCase(repo);

		await expect(useCase.execute("alice@example.com", "")).rejects.toThrow(
			"Invalid tutorial name",
		);
		expect(markTutorialCompleted).not.toHaveBeenCalled();
	});
});

describe("UpdateUsernameUseCase", () => {
	function setup(
		opts: {
			user?: User | null;
			takenSlug?: string;
			/** beginRename finds the account already changed by another rename. */
			conflict?: boolean;
		} = {},
	) {
		const order: string[] = [];
		const track =
			<T>(name: string, value?: T) =>
			() => {
				order.push(name);
				return Promise.resolve(value);
			};
		const findByEmail = vi
			.fn()
			.mockResolvedValue(opts.user === undefined ? fakeUser() : opts.user);
		const isUsernameHeld = vi.fn((slug: string) =>
			Promise.resolve(opts.takenSlug === slug),
		);
		const clearRenameFrom = vi.fn(track("clearRenameFrom"));
		const beginRename = vi.fn((_id: string, from: string, to: string) => {
			order.push("beginRename");
			return Promise.resolve(
				opts.conflict ? null : fakeUser({ username: to, renameFrom: from }),
			);
		});
		const disabledByRename = vi.fn(track("replaceDisabledBy", 0));
		const userRepo = {
			findByEmail,
			isUsernameHeld,
			clearRenameFrom,
			beginRename,
			replaceDisabledBy: disabledByRename,
		} as unknown as IUserRepository;

		const commentRename = vi.fn(track("comment.anonymizeByUsername", 2));
		const moderatorRefsRename = vi.fn(track("comment.replaceModeratorRefs", 0));
		const reportRename = vi.fn(track("commentReport.renameUsername", 0));
		const discussionRename = vi.fn(track("discussion.anonymizeByUsername", 1));
		const answerRename = vi.fn(track("discussionAnswer.anonymizeByUser", 3));
		const notifRename = vi.fn(track("notification.renameUsername", 4));
		const notifPurge = vi.fn(track("notification.deleteForUser", 0));
		const pushRename = vi.fn(track("pushSubscription.renameUsername", 1));
		const pushPurge = vi.fn(track("pushSubscription.deleteAllByUsername", 0));
		const reminderRename = vi.fn(track("readingReminder.renameUsername"));
		const reminderPurge = vi.fn(track("readingReminder.deleteByUsername"));

		return {
			useCase: new UpdateUsernameUseCase({
				user: userRepo,
				comment: {
					anonymizeByUsername: commentRename,
					replaceModeratorRefs: moderatorRefsRename,
				} as unknown as ICommentRepository,
				commentReport: {
					renameUsername: reportRename,
				} as unknown as ICommentReportRepository,
				discussion: {
					anonymizeByUsername: discussionRename,
				} as unknown as IDiscussionRepository,
				discussionAnswer: {
					anonymizeByUser: answerRename,
				} as unknown as IDiscussionAnswerRepository,
				notification: {
					renameUsername: notifRename,
					deleteForUser: notifPurge,
				} as unknown as INotificationRepository,
				pushSubscription: {
					renameUsername: pushRename,
					deleteAllByUsername: pushPurge,
				} as unknown as IPushSubscriptionRepository,
				readingReminder: {
					renameUsername: reminderRename,
					deleteByUsername: reminderPurge,
				} as unknown as IReadingReminderPreferenceRepository,
			}),
			order,
			beginRename,
			commentRename,
			moderatorRefsRename,
			reportRename,
			discussionRename,
			answerRename,
			notifRename,
			notifPurge,
			pushRename,
			pushPurge,
			reminderRename,
			reminderPurge,
			disabledByRename,
			clearRenameFrom,
		};
	}

	it("renames the user and cascades to every username-keyed record", async () => {
		const harness = setup();

		const result = await harness.useCase.execute(
			"alice@example.com",
			"alice-2",
		);

		// Compare-and-set claim that keeps the old slug held (renameFrom).
		expect(harness.beginRename).toHaveBeenCalledWith("u1", "alice", "alice-2");
		expect(harness.commentRename).toHaveBeenCalledWith("alice", "alice-2");
		expect(harness.moderatorRefsRename).toHaveBeenCalledWith(
			"alice",
			"alice-2",
		);
		expect(harness.reportRename).toHaveBeenCalledWith("alice", "alice-2");
		expect(harness.discussionRename).toHaveBeenCalledWith("alice", "alice-2");
		expect(harness.answerRename).toHaveBeenCalledWith("u1", "alice-2");
		expect(harness.notifRename).toHaveBeenCalledWith("alice", "alice-2");
		// Devices and reminders are keyed by username: without these the user
		// goes silent, and the next owner of "alice" would get them.
		expect(harness.pushRename).toHaveBeenCalledWith("alice", "alice-2");
		expect(harness.reminderRename).toHaveBeenCalledWith("alice", "alice-2");
		expect(harness.disabledByRename).toHaveBeenCalledWith("alice", "alice-2");
		expect(harness.clearRenameFrom).toHaveBeenCalledWith("u1");
		expect(result.username).toBe("alice-2");
		expect(result.renameFrom).toBeUndefined();
	});

	it("purges stale records under the new slug before claiming it, never after", async () => {
		const harness = setup();

		await harness.useCase.execute("alice@example.com", "alice-2");

		expect(harness.pushPurge).toHaveBeenCalledWith("alice-2");
		expect(harness.reminderPurge).toHaveBeenCalledWith("alice-2");
		expect(harness.notifPurge).toHaveBeenCalledWith("alice-2");
		const claim = harness.order.indexOf("beginRename");
		for (const purge of [
			"pushSubscription.deleteAllByUsername",
			"readingReminder.deleteByUsername",
			"notification.deleteForUser",
		]) {
			expect(harness.order.indexOf(purge)).toBeLessThan(claim);
		}
		expect(harness.order[harness.order.length - 1]).toBe("clearRenameFrom");
	});

	it("releases the old slug only after the cascade succeeded", async () => {
		const harness = setup();
		harness.notifRename.mockRejectedValueOnce(new Error("Atlas timeout"));

		await expect(
			harness.useCase.execute("alice@example.com", "alice-2"),
		).rejects.toThrow("Atlas timeout");
		expect(harness.clearRenameFrom).not.toHaveBeenCalled();
	});

	it("a retry with the same target finishes the pending cascade without purging the user's own rows", async () => {
		const harness = setup({
			user: fakeUser({ username: "alice-2", renameFrom: "alice" }),
		});

		const result = await harness.useCase.execute(
			"alice@example.com",
			"alice-2",
		);

		expect(harness.beginRename).not.toHaveBeenCalled();
		expect(harness.commentRename).toHaveBeenCalledWith("alice", "alice-2");
		expect(harness.pushRename).toHaveBeenCalledWith("alice", "alice-2");
		// "alice-2" is the live slug here: purging it would drop the devices
		// and reminder the first attempt already moved.
		expect(harness.pushPurge).not.toHaveBeenCalled();
		expect(harness.reminderPurge).not.toHaveBeenCalled();
		expect(harness.clearRenameFrom).toHaveBeenCalledWith("u1");
		expect(result.renameFrom).toBeUndefined();
	});

	it("a rename to a new target first finishes the pending one", async () => {
		const harness = setup({
			user: fakeUser({ username: "alice-2", renameFrom: "alice" }),
		});

		await harness.useCase.execute("alice@example.com", "alice-3");

		expect(harness.commentRename).toHaveBeenNthCalledWith(
			1,
			"alice",
			"alice-2",
		);
		expect(harness.beginRename).toHaveBeenCalledWith(
			"u1",
			"alice-2",
			"alice-3",
		);
		expect(harness.commentRename).toHaveBeenNthCalledWith(
			2,
			"alice-2",
			"alice-3",
		);
	});

	it("fails without cascading when another rename changed the account first", async () => {
		const harness = setup({ conflict: true });

		await expect(
			harness.useCase.execute("alice@example.com", "alice-2"),
		).rejects.toThrow("Rename conflict");
		expect(harness.commentRename).not.toHaveBeenCalled();
		expect(harness.clearRenameFrom).not.toHaveBeenCalled();
	});

	it("refuses an account that is being deleted", async () => {
		const harness = setup({
			user: fakeUser({
				deletion: {
					requestedAt: new Date(),
					communityIds: [],
					discussionIds: [],
				},
			}),
		});

		await expect(
			harness.useCase.execute("alice@example.com", "alice-2"),
		).rejects.toThrow("User not found");
		expect(harness.beginRename).not.toHaveBeenCalled();
	});

	it("rejects an invalid slug format", async () => {
		const harness = setup();

		await expect(
			harness.useCase.execute("alice@example.com", "Has Space"),
		).rejects.toThrow("Invalid username format");
		expect(harness.beginRename).not.toHaveBeenCalled();
	});

	it("rejects when the new slug is already taken", async () => {
		const harness = setup({ takenSlug: "bob" });

		await expect(
			harness.useCase.execute("alice@example.com", "bob"),
		).rejects.toThrow("Username already taken");
		expect(harness.beginRename).not.toHaveBeenCalled();
		expect(harness.pushPurge).not.toHaveBeenCalled();
	});

	it("is a noop when the slug is unchanged", async () => {
		const harness = setup();

		const result = await harness.useCase.execute("alice@example.com", "alice");

		expect(harness.beginRename).not.toHaveBeenCalled();
		expect(harness.commentRename).not.toHaveBeenCalled();
		expect(result.username).toBe("alice");
	});

	it("throws when the user doesn't exist", async () => {
		const harness = setup({ user: null });

		await expect(
			harness.useCase.execute("ghost@example.com", "valid"),
		).rejects.toThrow("User not found");
	});
});
