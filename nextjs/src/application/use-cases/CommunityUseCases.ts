import type { ICommunityRepository } from "@/domain/repositories/ICommunityRepository";
import type { ICommunityMembershipRepository } from "@/domain/repositories/ICommunityMembershipRepository";
import type { ICommunityFollowRepository } from "@/domain/repositories/ICommunityFollowRepository";
import type { IUserRepository } from "@/domain/repositories/IUserRepository";
import type { INotificationRepository } from "@/domain/repositories/INotificationRepository";
import type { Community } from "@/domain/entities/Community";
import type { ReadingGroup } from "@/lib/reading-group";
import {
	isActiveAccount,
	isEmailVerified,
	EmailNotVerifiedError,
} from "@/lib/auth-guards";

/** Hard cap on communities a single user can create. Surfaced as friendly UI error in Phase 4.2. */
export const MAX_COMMUNITIES_PER_USER = 3;

export const COMMUNITY_SLUG_PATTERN = /^[a-z0-9-]{2,40}$/;

/** A leader hears of one person's request to one community once in this time. */
const JOIN_NOTICE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** Addresses the site keeps for its own pages and endpoints. */
const RESERVED_COMMUNITY_SLUGS = new Set([
	"new",
	"mine",
	"me",
	"novo",
	"criar",
]);

/** A group's name and description as stored, or what is wrong with them. */
function cleanDetails(name: string, description = "") {
	const details = { name: name.trim(), description: description.trim() };
	if (details.name.length < 2 || details.name.length > 60) {
		throw new Error("Invalid name");
	}
	if (details.description.length > 500) {
		throw new Error("Description too long");
	}
	return details;
}

export interface CreateCommunityInput {
	actorEmail: string;
	slug: string;
	name: string;
	description?: string;
}

export class CreateCommunityUseCase {
	constructor(
		private readonly communityRepo: ICommunityRepository,
		private readonly userRepo: IUserRepository,
		private readonly memberships: ICommunityMembershipRepository,
		private readonly follows: ICommunityFollowRepository,
	) {}

	async execute(input: CreateCommunityInput): Promise<Community> {
		const actor = await this.userRepo.findByEmail(input.actorEmail);
		if (!actor?._id || !isActiveAccount(actor))
			throw new Error("Actor not found");

		// Gate: only verified users may create communities.
		if (!isEmailVerified(actor)) {
			throw new EmailNotVerifiedError();
		}

		const slug = input.slug.trim().toLowerCase();
		if (!COMMUNITY_SLUG_PATTERN.test(slug)) {
			throw new Error("Invalid slug");
		}
		if (RESERVED_COMMUNITY_SLUGS.has(slug)) {
			throw new Error("Slug already in use");
		}
		const { name, description } = cleanDetails(input.name, input.description);

		const existing = await this.communityRepo.findBySlug(slug);
		if (existing) throw new Error("Slug already in use");

		const created = await this.communityRepo.countCreatedBy(actor._id);
		if (created >= MAX_COMMUNITIES_PER_USER) {
			throw new Error("Community limit reached");
		}

		const community = await this.communityRepo.create({
			slug,
			name,
			description,
			createdBy: actor._id,
		});
		if (!community._id) return community;

		// Seed the creator as an approved moderator. Without this they'd be
		// the `createdBy` of a community they aren't a *member* of — and
		// since the comment↔community link is derived from approved
		// membership (see ListCommunityCommentsUseCase), their own comments
		// wouldn't associate with their community. Also auto-follow so the
		// community shows up in their reader selector, mirroring what
		// ApproveMemberUseCase does on approval.
		await this.memberships.seedCreator(actor._id, community._id);
		await this.communityRepo.incrementMemberCount(community._id, 1);
		const followed = await this.follows.follow(actor._id, community._id);
		if (followed) {
			await this.communityRepo.incrementFollowerCount(community._id, 1);
		}

		return community;
	}
}

// ── Community as prioritization profile (plan_community) ──
// Membership is request → moderator approves; the comment↔community
// association is DERIVED from approved membership (no communitySlug on
// new comments). Moderators = creator + creator-appointed.

/** Lets through who leads the group: its creator and its moderators. */
async function assertModerator(
	memberships: ICommunityMembershipRepository,
	actorId: string,
	communityId: string,
	creatorId: string,
): Promise<void> {
	if (actorId === creatorId) return;
	if (!(await memberships.isModerator(actorId, communityId))) {
		throw new Error("Apenas moderadores");
	}
}

export class RequestJoinCommunityUseCase {
	constructor(
		private readonly communities: ICommunityRepository,
		private readonly memberships: ICommunityMembershipRepository,
		private readonly userRepo: IUserRepository,
		// When wired, a new request notifies every moderator (and the
		// creator) of the community.
		private readonly notifications?: INotificationRepository,
	) {}
	async execute({
		slug,
		userId,
	}: {
		slug: string;
		userId: string;
	}): Promise<{ status: "pending" | "approved" }> {
		const community = await this.communities.findBySlug(slug);
		if (!community || !community._id)
			throw new Error("Comunidade não encontrada");
		// The bar for commenting: an account in use, with a confirmed e-mail.
		const actor = await this.userRepo.findById(userId);
		if (!isActiveAccount(actor)) throw new Error("Actor not found");
		if (!isEmailVerified(actor)) throw new EmailNotVerifiedError();
		const isNew = await this.memberships.createRequest(userId, community._id);
		// Notify all moderators (and the creator). Awaited but defensively
		// caught so a notification glitch never undoes the membership write
		// — the join row is the source of truth.
		if (isNew && this.notifications) {
			try {
				await this.notifyModeratorsOfRequest(community, userId);
			} catch {
				/* notifications are best-effort */
			}
		}
		// An existing row may already be approved.
		const status = await this.memberships.getStatus(userId, community._id);
		return { status: status ?? "pending" };
	}

	private async notifyModeratorsOfRequest(c: Community, requesterId: string) {
		const { notifications } = this;
		if (!notifications || !c._id) return;
		// Recipients = approved moderators + creator (deduped). The creator
		// always sees the request even if they aren't formally a moderator
		// row (shouldn't happen after the migration, but defensive).
		const rows = await this.memberships.listApprovedOrdered(c._id);
		const targetIds = new Set<string>(
			rows.filter((m) => m.role === "moderator").map((m) => m.userId),
		);
		targetIds.add(c.createdBy);
		targetIds.delete(requesterId); // never notify the requester themselves
		const targets = await this.userRepo.findManyByIds([...targetIds]);
		const [requester] = await this.userRepo.findManyByIds([requesterId]);
		const requesterUsername = requester?.username ?? "alguém";
		const docs = targets
			.filter((u) => u.username)
			.map((u) => ({
				recipient: u.username,
				actor: requesterUsername,
				type: "community_join_requested" as const,
				resourceType: "community" as const,
				resourceId: c._id ?? "",
				message: `@${requesterUsername} solicitou entrar em ${c.name}.`,
				// Opens the page of the group on its requests.
				url: `/communities/${c.slug}?gerenciar=pedidos`,
			}));
		// A leader who already heard about this person and community lately is
		// left out; the request itself stays listed for them to answer.
		const since = new Date(Date.now() - JOIN_NOTICE_WINDOW_MS);
		const unsent = await Promise.all(
			docs.map(async (doc) => {
				const sent = await notifications.existsFor(
					doc.recipient,
					doc.actor,
					doc.type,
					{ resourceId: doc.resourceId, since },
				);
				return sent ? null : doc;
			}),
		);
		const fresh = unsent.filter((doc) => doc !== null);
		if (fresh.length > 0) await notifications.createMany(fresh);
	}
}

export class ListJoinRequestsUseCase {
	constructor(
		private readonly communities: ICommunityRepository,
		private readonly memberships: ICommunityMembershipRepository,
	) {}
	async execute({ slug, actorId }: { slug: string; actorId: string }) {
		const community = await this.communities.findBySlug(slug);
		if (!community || !community._id)
			throw new Error("Comunidade não encontrada");
		await assertModerator(
			this.memberships,
			actorId,
			community._id,
			community.createdBy,
		);
		return this.memberships.listByStatus(community._id, "pending");
	}
}

export class ApproveMemberUseCase {
	constructor(
		private readonly communities: ICommunityRepository,
		private readonly memberships: ICommunityMembershipRepository,
		// Optional so callers that don't care about the auto-follow side
		// effect (older tests) keep compiling. New code wires the follow repo
		// so an approved member is auto-followed — they presumably want their
		// own community in the selector by default.
		private readonly follows?: ICommunityFollowRepository,
		private readonly userRepo?: IUserRepository,
		private readonly notifications?: INotificationRepository,
	) {}
	async execute({
		slug,
		actorId,
		targetUserId,
	}: {
		slug: string;
		actorId: string;
		targetUserId: string;
	}) {
		const community = await this.communities.findBySlug(slug);
		if (!community || !community._id)
			throw new Error("Comunidade não encontrada");
		await assertModerator(
			this.memberships,
			actorId,
			community._id,
			community.createdBy,
		);
		// A request whose account was deleted must not become a member (nor
		// a follower) of a user that no longer exists — drop the stale row.
		if (this.userRepo) {
			const [target] = await this.userRepo.findManyByIds([targetUserId]);
			if (!target || target.deletion) {
				await this.memberships.removePending(targetUserId, community._id);
				throw new Error("Solicitação não encontrada");
			}
		}
		const changed = await this.memberships.setStatus(
			targetUserId,
			community._id,
			"approved",
		);
		if (changed) await this.communities.incrementMemberCount(community._id, 1);
		// Auto-follow on approval (idempotent — `follow()` returns false when
		// the row was already there). Only bump followerCount on a fresh row,
		// and only when this call actually approved someone: re-approving (or
		// approving a request that no longer exists) must not re-follow.
		if (this.follows && changed) {
			const created = await this.follows.follow(targetUserId, community._id);
			if (created)
				await this.communities.incrementFollowerCount(community._id, 1);
		}
		// Notify the approved user. Only fires when the status flipped this
		// turn — re-approving someone already approved is a no-op upstream
		// so we skip the notification too.
		if (changed && this.notifications && this.userRepo) {
			try {
				await this.notifyApproved(community, targetUserId, actorId);
			} catch {
				/* best-effort */
			}
		}
		// Returned so the route can echo it to the client, which uses it to
		// avoid drifting the optimistic memberCount on a re-approval no-op
		// (Copilot review on PR #205).
		return { changed };
	}

	private async notifyApproved(
		c: Community,
		targetUserId: string,
		actorId: string,
	) {
		if (!this.notifications || !this.userRepo || !c._id) return;
		const [target, actor] = await Promise.all([
			this.userRepo.findManyByIds([targetUserId]).then((l) => l[0]),
			this.userRepo.findManyByIds([actorId]).then((l) => l[0]),
		]);
		if (!target?.username) return;
		await this.notifications.create({
			recipient: target.username,
			actor: actor?.username ?? "alguém",
			type: "community_join_approved",
			resourceType: "community",
			resourceId: c._id,
			message: `Você foi aprovado em ${c.name}.`,
			url: `/communities/${c.slug}`,
		});
	}
}

/**
 * List approved members of a community, enriched with username + role + an
 * `isCreator` flag. Used by the community-detail page to render the
 * moderator-management list — the role badge + the (creator-only) "Tornar
 * moderador" toggle.
 *
 * The caller decides who may read it (`canSeeMemberNames`); the moderation
 * actions on top of it are gated by SetModeratorUseCase (creator-only).
 */
export interface CommunityMemberView {
	userId: string;
	username: string | null;
	role: "member" | "moderator";
	isCreator: boolean;
	joinedAt?: Date;
	emailVerified: boolean;
}

export class ListCommunityMembersUseCase {
	constructor(
		private readonly communities: ICommunityRepository,
		private readonly memberships: ICommunityMembershipRepository,
		private readonly userRepo: IUserRepository,
	) {}
	async execute(slug: string): Promise<CommunityMemberView[]> {
		const community = await this.communities.findBySlug(slug);
		if (!community?._id) return [];
		// Whoever is counted as participating is listed, status written or not.
		const rows = await this.memberships.listApprovedOrdered(community._id);
		if (rows.length === 0) return [];
		const users = await this.userRepo.findManyByIds(rows.map((m) => m.userId));
		const userById = new Map(users.map((u) => [u._id ?? "", u]));
		// Creator first, then moderators (alphabetical), then plain members
		// (alphabetical). Tie-breaking on username keeps the order stable
		// between refreshes so the UI doesn't visually shuffle on re-fetch.
		return rows
			.map((row): CommunityMemberView => {
				const user = userById.get(row.userId);
				return {
					userId: row.userId,
					username: user?.username ?? null,
					role: row.role ?? "member",
					isCreator: row.userId === community.createdBy,
					joinedAt: row.joinedAt,
					emailVerified: Boolean(user?.emailVerifiedAt),
				};
			})
			.sort((a, b) => {
				if (a.isCreator !== b.isCreator) return a.isCreator ? -1 : 1;
				if (a.role !== b.role) return a.role === "moderator" ? -1 : 1;
				return (a.username ?? "").localeCompare(b.username ?? "", "pt-BR");
			});
	}
}

export class RejectMemberUseCase {
	constructor(
		private readonly communities: ICommunityRepository,
		private readonly memberships: ICommunityMembershipRepository,
	) {}
	async execute({
		slug,
		actorId,
		targetUserId,
	}: {
		slug: string;
		actorId: string;
		targetUserId: string;
	}) {
		const community = await this.communities.findBySlug(slug);
		if (!community || !community._id)
			throw new Error("Comunidade não encontrada");
		await assertModerator(
			this.memberships,
			actorId,
			community._id,
			community.createdBy,
		);
		// Only pending requests can be rejected. Removing an approved row here
		// would leave memberCount one too high (and could drop the creator).
		const removed = await this.memberships.removePending(
			targetUserId,
			community._id,
		);
		if (!removed) throw new Error("Solicitação não encontrada");
	}
}

// ── Follow (plan_community follow-up) ──────────────────────────────────
// Follow is a viewer-controlled opt-in: any signed-in user can follow
// any community, and it's the FOLLOW list (not membership) that populates
// the active-community selector. Membership stays for "whose comments
// are featured/prioritized on the community". The two are intentionally
// orthogonal — approving a member auto-creates a follow (see
// ApproveMemberUseCase) but the inverse never holds.

export class FollowCommunityUseCase {
	constructor(
		private readonly communities: ICommunityRepository,
		private readonly follows: ICommunityFollowRepository,
	) {}
	async execute({ slug, userId }: { slug: string; userId: string }) {
		const community = await this.communities.findBySlug(slug);
		if (!community || !community._id)
			throw new Error("Comunidade não encontrada");
		const created = await this.follows.follow(userId, community._id);
		if (created)
			await this.communities.incrementFollowerCount(community._id, 1);
		return { followed: true, alreadyFollowed: !created };
	}
}

export class UnfollowCommunityUseCase {
	constructor(
		private readonly communities: ICommunityRepository,
		private readonly follows: ICommunityFollowRepository,
	) {}
	async execute({ slug, userId }: { slug: string; userId: string }) {
		const community = await this.communities.findBySlug(slug);
		if (!community || !community._id)
			throw new Error("Comunidade não encontrada");
		const removed = await this.follows.unfollow(userId, community._id);
		if (removed)
			await this.communities.incrementFollowerCount(community._id, -1);
		return { followed: false, didRemove: removed };
	}
}

export class MyFollowedCommunitiesUseCase {
	constructor(
		private readonly communities: ICommunityRepository,
		private readonly follows: ICommunityFollowRepository,
	) {}
	async execute(userId: string): Promise<Community[]> {
		const ids = await this.follows.followedCommunityIds(userId);
		if (ids.length === 0) return [];
		const list = await this.communities.findManyByIds(ids);
		// findManyByIds order is undefined; preserve the follow-recency order
		// so the most recently followed community appears first in the picker.
		const byId = new Map(list.map((c) => [c._id ?? "", c]));
		const ordered: Community[] = [];
		for (const id of ids) {
			const community = byId.get(id);
			if (community) ordered.push(community);
		}
		return ordered;
	}
}

export class MyFollowStatusUseCase {
	constructor(
		private readonly communities: ICommunityRepository,
		private readonly follows: ICommunityFollowRepository,
	) {}
	async execute({ slug, userId }: { slug: string; userId: string }) {
		const community = await this.communities.findBySlug(slug);
		if (!community || !community._id) return { following: false };
		return { following: await this.follows.isFollowing(userId, community._id) };
	}
}

/**
 * The group a reader chose to read with: how the screen should name it, and
 * the usernames whose comments are its notes. No such group → null and nobody.
 * Comment↔group is derived from approved membership (plan_community).
 */
export class GetReadingGroupUseCase {
	constructor(
		private readonly communities: ICommunityRepository,
		private readonly memberships: ICommunityMembershipRepository,
		private readonly follows: ICommunityFollowRepository,
		private readonly userRepo: IUserRepository,
	) {}

	async execute(input: {
		slug: string | null;
		viewerId?: string | null;
	}): Promise<{ group: ReadingGroup | null; usernames: Set<string> }> {
		const slug = input.slug?.trim().toLowerCase();
		const found = slug ? await this.communities.findBySlug(slug) : null;
		if (!found?._id) return { group: null, usernames: new Set() };

		const ids = await this.memberships.approvedUserIds(found._id);
		const users = ids.length ? await this.userRepo.findManyByIds(ids) : [];
		const { viewerId } = input;
		return {
			group: {
				slug: found.slug,
				name: found.name,
				following: viewerId
					? await this.follows.isFollowing(viewerId, found._id)
					: null,
				viewerIsMember: viewerId ? ids.includes(viewerId) : false,
			},
			usernames: new Set(users.map((row) => row.username)),
		};
	}
}

export class SetModeratorUseCase {
	constructor(
		private readonly communities: ICommunityRepository,
		private readonly memberships: ICommunityMembershipRepository,
		private readonly userRepo?: IUserRepository,
		private readonly notifications?: INotificationRepository,
	) {}
	async execute({
		slug,
		actorId,
		targetUserId,
		makeModerator,
	}: {
		slug: string;
		actorId: string;
		targetUserId: string;
		makeModerator: boolean;
	}) {
		const community = await this.communities.findBySlug(slug);
		if (!community || !community._id)
			throw new Error("Comunidade não encontrada");
		if (community.createdBy !== actorId) {
			throw new Error("Apenas o criador gerencia moderadores");
		}
		if (targetUserId === community.createdBy) {
			throw new Error("O criador sempre lidera o grupo");
		}
		const status = await this.memberships.getStatus(
			targetUserId,
			community._id,
		);
		if (status !== "approved") {
			throw new Error("Participação não encontrada");
		}
		const changed = await this.memberships.setRole(
			targetUserId,
			community._id,
			makeModerator ? "moderator" : "member",
		);
		// Only fire on promotion (member → moderator). Demotion is silent —
		// being demoted isn't a celebratory event and the user may already
		// notice via the UI.
		if (changed && makeModerator && this.notifications && this.userRepo) {
			try {
				await this.notifyPromoted(community, targetUserId, actorId);
			} catch {
				/* best-effort */
			}
		}
	}

	private async notifyPromoted(
		c: Community,
		targetUserId: string,
		actorId: string,
	) {
		if (!this.notifications || !this.userRepo || !c._id) return;
		const [target, actor] = await Promise.all([
			this.userRepo.findManyByIds([targetUserId]).then((l) => l[0]),
			this.userRepo.findManyByIds([actorId]).then((l) => l[0]),
		]);
		if (!target?.username) return;
		await this.notifications.create({
			recipient: target.username,
			actor: actor?.username ?? "alguém",
			type: "community_role_promoted",
			resourceType: "community",
			resourceId: c._id,
			message: `Agora você ajuda a liderar o grupo ${c.name}.`,
			url: `/communities/${c.slug}`,
		});
	}
}

export const CREATOR_STAYS_MESSAGE =
	"Quem criou o grupo não pode ser retirado dele.";

/**
 * Takes a participant out of a group, and the group off their list. The
 * creator removes anyone else, who helps to lead removes plain participants,
 * and a site moderator removes anyone but the creator. No notice is sent.
 */
export class RemoveMemberUseCase {
	constructor(
		private readonly communities: ICommunityRepository,
		private readonly memberships: ICommunityMembershipRepository,
		private readonly follows: ICommunityFollowRepository,
	) {}

	async execute(input: {
		slug: string;
		actorId: string;
		actorIsSiteModerator: boolean;
		targetUserId: string;
	}): Promise<void> {
		const found = await this.communities.findBySlug(input.slug);
		if (!found?._id) throw new Error("Comunidade não encontrada");
		const { actorId, targetUserId } = input;
		const overAll = input.actorIsSiteModerator || actorId === found.createdBy;
		if (!overAll) {
			await assertModerator(
				this.memberships,
				actorId,
				found._id,
				found.createdBy,
			);
		}
		if (targetUserId === found.createdBy) {
			throw new Error(CREATOR_STAYS_MESSAGE);
		}
		const row = await this.memberships.findOne(targetUserId, found._id);
		if (row?.status !== "approved") {
			throw new Error("Participação não encontrada");
		}
		if (!overAll && row.role === "moderator") {
			throw new Error("Apenas o criador retira quem ajuda a liderar");
		}
		const removed = await this.memberships.removeReturningStatus(
			targetUserId,
			found._id,
		);
		// Gone in the meantime: whoever removed the row did the counting.
		if (removed !== "approved") {
			throw new Error("Participação não encontrada");
		}
		await this.communities.incrementMemberCount(found._id, -1);
		if (await this.follows.unfollow(targetUserId, found._id)) {
			await this.communities.incrementFollowerCount(found._id, -1);
		}
	}
}

/**
 * Name and description of a group, for its creator and site moderators. The
 * address stays as it was created.
 */
export class UpdateCommunityUseCase {
	constructor(private readonly communities: ICommunityRepository) {}

	async execute(input: {
		slug: string;
		actorId: string;
		actorIsSiteModerator: boolean;
		name: string;
		description: string;
	}): Promise<Community> {
		const found = await this.communities.findBySlug(input.slug);
		if (!found?._id) throw new Error("Comunidade não encontrada");
		if (!input.actorIsSiteModerator && input.actorId !== found.createdBy) {
			throw new Error("Apenas o criador edita o grupo");
		}
		const updated = await this.communities.updateDetails(
			found._id,
			cleanDetails(input.name, input.description),
		);
		if (!updated) throw new Error("Comunidade não encontrada");
		return updated;
	}
}

/**
 * Hard-delete a community. Creator-only — moderators can't dissolve a
 * group out from under the person who started it. Cascade is fan-out
 * across the three join collections; comments stay because they belong
 * to the verse, not the community (the community↔comment link is
 * derived via `approvedUserIds` and simply yields an empty set once
 * the rows are gone).
 *
 * Returns the per-collection deletion counts so the API can surface
 * them in the response for audit/UI purposes.
 */
export class DeleteCommunityUseCase {
	constructor(
		private readonly communities: ICommunityRepository,
		private readonly memberships: ICommunityMembershipRepository,
		private readonly follows: ICommunityFollowRepository,
	) {}

	async execute({ slug, actorId }: { slug: string; actorId: string }): Promise<{
		removedMemberships: number;
		removedFollows: number;
	}> {
		const community = await this.communities.findBySlug(slug);
		if (!community || !community._id) {
			throw new Error("Comunidade não encontrada");
		}
		if (community.createdBy !== actorId) {
			throw new Error("Apenas o criador pode excluir a comunidade");
		}
		return deleteCommunityCascade(
			{
				communities: this.communities,
				memberships: this.memberships,
				follows: this.follows,
			},
			community._id,
		);
	}
}

/**
 * Remove a community with its membership and follow rows. Order: drop the
 * join rows first so a partial failure leaves the community visible (and
 * re-attemptable) rather than orphaning memberships against a missing
 * community.
 */
async function deleteCommunityCascade(
	repos: {
		communities: ICommunityRepository;
		memberships: ICommunityMembershipRepository;
		follows: ICommunityFollowRepository;
	},
	communityId: string,
): Promise<{ removedMemberships: number; removedFollows: number }> {
	const [removedMemberships, removedFollows] = await Promise.all([
		repos.memberships.removeAllByCommunity(communityId),
		repos.follows.removeAllByCommunity(communityId),
	]);
	await repos.communities.deleteById(communityId);
	return { removedMemberships, removedFollows };
}

/**
 * Account-deletion step for the communities the user created: each one is
 * handed to the most senior approved moderator (or, failing that, the most
 * senior approved member) who still has an account; a community with nobody
 * left to take it over is deleted. Runs before the user's own membership
 * rows go, and is safe to repeat — handed-over communities no longer list
 * the user as creator.
 */
export class HandOverOwnedCommunitiesUseCase {
	constructor(
		private readonly communities: ICommunityRepository,
		private readonly memberships: ICommunityMembershipRepository,
		private readonly follows: ICommunityFollowRepository,
		private readonly userRepo: IUserRepository,
		private readonly notifications?: INotificationRepository,
	) {}

	async execute(userId: string): Promise<{
		handedOver: Array<{ communityId: string; newCreatorId: string }>;
		deleted: string[];
	}> {
		const handedOver: Array<{ communityId: string; newCreatorId: string }> = [];
		const deleted: string[] = [];
		for (const c of await this.communities.listCreatedBy(userId)) {
			if (!c._id) continue;
			const successor = await this.pickSuccessor(c._id, userId);
			if (!successor) {
				await deleteCommunityCascade(
					{
						communities: this.communities,
						memberships: this.memberships,
						follows: this.follows,
					},
					c._id,
				);
				deleted.push(c._id);
				continue;
			}
			// Make sure the new creator can moderate before flipping
			// createdBy (the commit point). seedCreator is idempotent and the
			// successor is already approved, so memberCount doesn't change.
			await this.memberships.seedCreator(successor.id, c._id);
			await this.communities.setCreatedBy(c._id, successor.id);
			handedOver.push({ communityId: c._id, newCreatorId: successor.id });
			if (successor.username && this.notifications) {
				try {
					await this.notifications.create({
						recipient: successor.username,
						actor: "system",
						type: "community_role_promoted",
						resourceType: "community",
						resourceId: c._id,
						message: `Você agora é responsável pelo grupo ${c.name}.`,
						url: `/communities/${c.slug}`,
					});
				} catch {
					/* best-effort */
				}
			}
		}
		return { handedOver, deleted };
	}

	private async pickSuccessor(
		communityId: string,
		leavingUserId: string,
	): Promise<{ id: string; username?: string } | null> {
		const candidates = (
			await this.memberships.listApprovedOrdered(communityId)
		).filter((m) => m.userId !== leavingUserId);
		if (candidates.length === 0) return null;
		const live = new Map(
			(
				await this.userRepo.findManyByIds(candidates.map((row) => row.userId))
			).map((found) => [found._id, found]),
		);
		for (const m of candidates) {
			const user = live.get(m.userId);
			// Disabled accounts can't sign in to manage it, and one that is
			// being deleted itself would leave the community ownerless again.
			if (user && isActiveAccount(user)) {
				return { id: m.userId, username: user.username };
			}
		}
		return null;
	}
}
