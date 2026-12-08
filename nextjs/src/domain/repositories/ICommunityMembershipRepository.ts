import { CommunityMembership } from "@/domain/entities/CommunityMembership";

export interface ICommunityMembershipRepository {
	/**
	 * Idempotent join — returns `true` only when the row was newly created.
	 * Existing memberships short-circuit so the use case knows whether to
	 * bump the community's memberCount counter.
	 */
	join(userId: string, communityId: string): Promise<boolean>;
	/** Returns `true` if a row was actually removed (drives counter decrement). */
	leave(userId: string, communityId: string): Promise<boolean>;
	isMember(userId: string, communityId: string): Promise<boolean>;
	/** Community._id list the user belongs to, newest-first. */
	listCommunityIdsForUser(userId: string): Promise<string[]>;
	/** Paginated member list of a community (User._id only). */
	listMemberIds(
		communityId: string,
		page: number,
		pageSize: number,
	): Promise<{ items: string[]; total: number }>;
	/** Raw rows for tests / future audit views. */
	listForUser(userId: string): Promise<CommunityMembership[]>;

	// ── Moderation / prioritization (plan_community) ──
	/**
	 * Idempotent pending join request (no-op if a row already exists).
	 * Returns `true` only when this call created the row.
	 */
	createRequest(userId: string, communityId: string): Promise<boolean>;
	/**
	 * Seed the community creator as an approved moderator in one upsert.
	 * Unlike `createRequest`, this forces `status: "approved"` and
	 * `role: "moderator"` even on an existing row — the creator is always
	 * a full member of their own community.
	 */
	seedCreator(userId: string, communityId: string): Promise<void>;
	listByStatus(
		communityId: string,
		status: "pending" | "approved",
	): Promise<CommunityMembership[]>;
	setStatus(
		userId: string,
		communityId: string,
		status: "pending" | "approved",
	): Promise<boolean>;
	remove(userId: string, communityId: string): Promise<boolean>;
	/**
	 * Atomically remove the (user, community) row and return the status it
	 * had at that moment (legacy status-less rows read as "approved"), or
	 * null if there was none. Lets the caller decrement memberCount exactly
	 * once even when an approval races the removal.
	 */
	removeReturningStatus(
		userId: string,
		communityId: string,
	): Promise<"pending" | "approved" | null>;
	/** Remove the row only while it is still a pending request. */
	removePending(userId: string, communityId: string): Promise<boolean>;
	/** LGPD cascade: drop every membership row (any status) of this user. */
	removeAllByUser(userId: string): Promise<number>;
	/**
	 * Approved members (legacy-tolerant), moderators first, each group in
	 * join order. Used to pick a new creator when the creator's account is
	 * deleted.
	 */
	listApprovedOrdered(communityId: string): Promise<CommunityMembership[]>;
	/**
	 * Returns this (user, community) row's status — or `null` if no row
	 * exists (legacy status-less rows read as "approved"). Single O(1)
	 * lookup against the composite unique index;
	 * cheaper than `approvedUserIds().includes(userId)` for big
	 * communities. Used by the leave route to decide whether to
	 * decrement memberCount.
	 */
	getStatus(
		userId: string,
		communityId: string,
	): Promise<"pending" | "approved" | null>;
	/**
	 * Single-row lookup (O(1) via the composite unique index). Used by
	 * /membership/me to avoid `listForUser` + in-memory find when only
	 * one community is in scope.
	 */
	findOne(
		userId: string,
		communityId: string,
	): Promise<CommunityMembership | null>;
	countApproved(communityId: string): Promise<number>;
	approvedUserIds(communityId: string): Promise<string[]>;
	/**
	 * `approvedUserIds` for many communities in one query, keyed by
	 * communityId; communities without approved members are absent.
	 */
	approvedUserIdsByCommunity(
		communityIds: string[],
	): Promise<Record<string, string[]>>;
	setRole(
		userId: string,
		communityId: string,
		role: "member" | "moderator",
	): Promise<boolean>;
	isModerator(userId: string, communityId: string): Promise<boolean>;
	/**
	 * Cascade-remove every membership row (pending + approved) for a
	 * community. Used by [[DeleteCommunityUseCase]] — returns the deletion
	 * count so the caller can audit-log it.
	 */
	removeAllByCommunity(communityId: string): Promise<number>;
}
