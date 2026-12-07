import {
	ICommentRepository,
	CommunityFilter,
} from "@/domain/repositories/ICommentRepository";
import { ICommentLikeRepository } from "@/domain/repositories/ICommentLikeRepository";
import { ICommentReportRepository } from "@/domain/repositories/ICommentReportRepository";
import { ICommunityRepository } from "@/domain/repositories/ICommunityRepository";
import { ICommunityMembershipRepository } from "@/domain/repositories/ICommunityMembershipRepository";
import { IUserRepository } from "@/domain/repositories/IUserRepository";
import { IVerseRepository } from "@/domain/repositories/IVerseRepository";
import { Comment } from "@/domain/entities/Comment";
import type { ReviewCursor, ReviewPage } from "@/domain/entities/CommentReview";
import {
	isActiveAccount,
	isEmailVerified,
	EmailNotVerifiedError,
} from "@/lib/auth-guards";
import { assertCommentContent } from "@/lib/content-limits";

/** The same words: a text box rewrites line breaks and outer space on save. */
function sameText(a: string, b: string): boolean {
	const normalize = (text: string) => text.replace(/\r\n?/g, "\n").trim();
	return normalize(a) === normalize(b);
}

export class GetVerseCommentsUseCase {
	constructor(private readonly commentRepo: ICommentRepository) {}

	async execute(
		verseId: string,
		communities?: CommunityFilter,
	): Promise<Comment[]> {
		const comments = await (communities === undefined
			? this.commentRepo.findByVerseId(verseId)
			: this.commentRepo.findByVerseIdFiltered(verseId, communities));
		return comments;
	}
}

export class ListCommunityCommentsUseCase {
	constructor(
		private readonly commentRepo: ICommentRepository,
		private readonly communityRepo: ICommunityRepository,
		private readonly membershipRepo: ICommunityMembershipRepository,
		private readonly userRepo: IUserRepository,
	) {}

	/**
	 * plan_community: comments are linked to a community via **approved
	 * membership** of the author, not via a `communitySlug` tag on the
	 * comment. We resolve community → approved userIds → usernames → comments
	 * authored by anyone in that set, paginated, newest-first.
	 *
	 * Returns `{ items: [], total: 0 }` for an unknown slug or a community
	 * with no approved members — no DB churn for either case.
	 *
	 * `q` is an optional substring search (case-insensitive) over comment
	 * text + bookReference. Used by the search bar on /communities/<slug>.
	 */
	async execute(
		slug: string,
		page: number,
		pageSize: number,
		opts?: { q?: string },
	) {
		const community = await this.communityRepo.findBySlug(slug);
		if (!community?._id) return { items: [], total: 0 };
		const userIds = await this.membershipRepo.approvedUserIds(community._id);
		if (userIds.length === 0) return { items: [], total: 0 };
		const users = await this.userRepo.findManyByIds(userIds);
		const usernames = users.map((u) => u.username).filter(Boolean);
		if (usernames.length === 0) return { items: [], total: 0 };
		return this.commentRepo.findByUsernamesPaginated(
			usernames,
			page,
			pageSize,
			opts,
		);
	}
}

export class GetAllCommentsPaginatedUseCase {
	constructor(private readonly commentRepo: ICommentRepository) {}

	async execute(page: number, pageSize: number): Promise<Comment[]> {
		const comments = await this.commentRepo.findAllPaginated(page, pageSize);
		return comments;
	}
}

export class GetUserFavoritesUseCase {
	constructor(
		private readonly commentRepo: ICommentRepository,
		private readonly likeRepo: ICommentLikeRepository,
	) {}

	/**
	 * Comments the user has liked, ordered by like createdAt desc.
	 * Each comment is enriched with `likeCount` and `likedByMe: true`.
	 */
	async execute(
		userId: string,
		page: number,
		pageSize: number,
	): Promise<Comment[]> {
		const ids = await this.likeRepo.findCommentIdsLikedBy(
			userId,
			page,
			pageSize,
		);
		if (ids.length === 0) return [];
		const [comments, counts] = await Promise.all([
			this.commentRepo.findManyByIds(ids),
			this.likeRepo.countByComment(ids),
		]);
		const byId = new Map(comments.map((c) => [c._id ?? "", c]));
		const ordered: Comment[] = [];
		for (const id of ids) {
			const comment = byId.get(id);
			if (!comment) continue; // comment was hard-deleted but the like row hasn't been pruned yet
			if (comment.hiddenAt) continue; // soft-hidden — drop from the public favorites list
			ordered.push({
				...comment,
				likeCount: counts.get(id) ?? 0,
				likedByMe: true,
			});
		}
		return ordered;
	}
}

export interface CreateCommentInput {
	verseId: string;
	username: string;
	text: string;
	tags: string[];
	onTitle?: boolean;
	/** Optional community to post into. Caller may omit for the general feed. */
	communitySlug?: string;
}

export class CreateCommentUseCase {
	constructor(
		private readonly commentRepo: ICommentRepository,
		private readonly verseRepo: IVerseRepository,
		private readonly userRepo: IUserRepository,
		private readonly communityRepo?: ICommunityRepository,
		private readonly membershipRepo?: ICommunityMembershipRepository,
	) {}

	async execute(input: CreateCommentInput): Promise<Comment> {
		// Gate: only verified users may post comments.
		const user = await this.userRepo.findByUsername(input.username);
		if (user && !isActiveAccount(user)) throw new Error("Unauthorized");
		if (!isEmailVerified(user)) {
			throw new EmailNotVerifiedError();
		}
		assertCommentContent(input.text, input.tags);

		const verse = await this.verseRepo.findById(input.verseId);
		if (!verse) throw new Error("Verse not found");

		const bookRef =
			verse.reference ??
			`${verse.abbrev} ${verse.chapter}:${verse.verseNumber}`;

		// plan_community: commenting no longer chooses/joins a community.
		// Community↔comment is derived from approved membership at read time
		// (see partitionByApproved). communitySlug is never written by this
		// path; legacy values on old docs are kept but ignored on read.
		return this.commentRepo.create({
			verseId: verse._id ?? "",
			username: input.username,
			onTitle: input.onTitle ?? false,
			bookReference: bookRef,
			text: input.text,
			tags: input.tags,
		});
	}
}

export class UpdateCommentUseCase {
	constructor(
		private readonly commentRepo: ICommentRepository,
		private readonly userRepo: IUserRepository,
	) {}

	/**
	 * Owner only. The verification seal vouches for the text a moderator read,
	 * so a new text loses it unless the person editing is a moderator.
	 */
	async execute(
		id: string,
		username: string,
		text: string,
		tags: string[],
	): Promise<Comment> {
		const comment = await this.commentRepo.findById(id);
		if (!comment) throw new Error("Comment not found");
		if (comment.username !== username) throw new Error("Unauthorized");
		assertCommentContent(text, tags);

		// Unless a moderator wrote it, a new text is stored without a seal, whether
		// or not the comment had one when it was read above.
		const dropVerification =
			!sameText(comment.text, text) && !(await this.isModerator(username));
		const updated = await this.commentRepo.update(
			id,
			{ text, tags },
			{ dropVerification },
		);
		if (!updated) throw new Error("Failed to update comment");
		return updated;
	}

	/** Read from the stored account, which is current. */
	private async isModerator(username: string): Promise<boolean> {
		const user = await this.userRepo.findByUsername(username);
		return isActiveAccount(user) && user?.moderator === true;
	}
}

export class DeleteCommentUseCase {
	constructor(
		private readonly commentRepo: ICommentRepository,
		private readonly likeRepo?: ICommentLikeRepository,
		private readonly reportRepo?: ICommentReportRepository,
	) {}

	async execute(
		id: string,
		username: string,
		isModerator = false,
	): Promise<void> {
		const comment = await this.commentRepo.findById(id);
		if (!comment) throw new Error("Comment not found");
		if (!isModerator && comment.username !== username)
			throw new Error("Unauthorized");
		await this.commentRepo.delete(id);
		// Cascade likes + reports for the dead comment so the join collections
		// don't grow orphaned rows. Best-effort — failure here doesn't undo
		// the delete (the source of truth for "is this comment alive" is the
		// CommentModel doc, which we just removed).
		if (this.likeRepo) {
			await this.likeRepo.deleteAllByComment(id).catch(() => {
				// Best-effort: see above.
			});
		}
		if (this.reportRepo) {
			await this.reportRepo.deleteAllByComment(id).catch(() => {
				// Best-effort: see above.
			});
		}
	}
}

export interface ToggleLikeResult {
	commentId: string;
	likeCount: number;
	likedByMe: boolean;
}

export class ToggleLikeUseCase {
	constructor(
		private readonly commentRepo: ICommentRepository,
		private readonly likeRepo: ICommentLikeRepository,
	) {}

	async execute(commentId: string, userId: string): Promise<ToggleLikeResult> {
		// Confirm the comment exists so callers get a clean 404 instead of
		// silently flipping the join row for a non-existent target.
		const comment = await this.commentRepo.findById(commentId);
		if (!comment) throw new Error("Comment not found");

		const wasLiked = await this.likeRepo.hasLiked(userId, commentId);
		if (wasLiked) {
			await this.likeRepo.unlike(userId, commentId);
		} else {
			await this.likeRepo.like(userId, commentId);
		}

		const counts = await this.likeRepo.countByComment([commentId]);
		return {
			commentId,
			likeCount: counts.get(commentId) ?? 0,
			likedByMe: !wasLiked,
		};
	}
}

export interface ReportCommentResult {
	commentId: string;
	reportCount: number;
	reportedByMe: boolean;
}

export class ReportCommentUseCase {
	constructor(
		private readonly commentRepo: ICommentRepository,
		private readonly reportRepo: ICommentReportRepository,
	) {}

	async execute(
		commentId: string,
		userId: string,
		username: string,
	): Promise<ReportCommentResult> {
		const comment = await this.commentRepo.findById(commentId);
		if (!comment) throw new Error("Comment not found");

		await this.reportRepo.report(userId, username, commentId);
		const counts = await this.reportRepo.countByComment([commentId]);
		return {
			commentId,
			reportCount: counts.get(commentId) ?? 0,
			reportedByMe: true,
		};
	}
}

export class ListReportedCommentsUseCase {
	constructor(
		private readonly commentRepo: ICommentRepository,
		private readonly reportRepo: ICommentReportRepository,
	) {}

	/**
	 * Reported comments paginated by report count desc. Each item is the
	 * Comment doc enriched with `reportCount` + `reporters` (snapshot
	 * usernames) so the moderation panel renders without an extra round-trip.
	 */
	async execute(page: number, pageSize: number): Promise<Comment[]> {
		const aggregates = await this.reportRepo.findReportedCommentIds(
			page,
			pageSize,
		);
		if (aggregates.length === 0) return [];
		const ids = aggregates.map((a) => a.commentId);
		const comments = await this.commentRepo.findManyByIds(ids);
		const byId = new Map(comments.map((c) => [c._id ?? "", c]));
		const ordered: Comment[] = [];
		for (const a of aggregates) {
			const comment = byId.get(a.commentId);
			if (!comment) continue; // stale report rows for a hard-deleted comment
			ordered.push({
				...comment,
				reportCount: a.reportCount,
				reporters: a.reporters,
			});
		}
		return ordered;
	}
}

export interface ModerationCursor {
	createdAt: Date;
	id: string;
}

export interface ListAllCommentsResult {
	items: Comment[];
	nextCursor: ModerationCursor | null;
}

export class ListAllCommentsForModerationUseCase {
	constructor(
		private readonly commentRepo: ICommentRepository,
		private readonly reportRepo: ICommentReportRepository,
	) {}

	/**
	 * Cursor-paginated all-comments view for moderators. Each item is
	 * enriched with `reportCount` (best-effort batch lookup). `nextCursor`
	 * is null when there are no more results — UI hides the "Carregar mais"
	 * button on null.
	 */
	async execute(opts: {
		q?: string;
		cursor?: ModerationCursor | null;
		limit: number;
	}): Promise<ListAllCommentsResult> {
		const { items, nextCursor } = await this.commentRepo.findForModeration({
			q: opts.q,
			cursor: opts.cursor,
			limit: opts.limit,
			// Moderators must see soft-hidden comments to be able to un-hide them.
			includeHidden: true,
		});
		if (items.length === 0) return { items, nextCursor };

		const ids = items.map((c) => c._id ?? "").filter(Boolean);
		const counts = await this.reportRepo.countByComment(ids);
		const enriched = items.map((c) => ({
			...c,
			reportCount: counts.get(c._id ?? "") ?? 0,
		}));
		return { items: enriched, nextCursor };
	}
}

export class ListCommentsForReviewUseCase {
	constructor(private readonly commentRepo: ICommentRepository) {}

	/** What waits for the moderation. Moderator-gated by the caller. */
	async execute(opts: {
		limit: number;
		cursor?: ReviewCursor | null;
	}): Promise<ReviewPage> {
		const page = await this.commentRepo.findForReview(opts);
		return page;
	}
}

/** The text the moderator was looking at is not the stored one any more. */
export const COMMENT_CHANGED_ERROR = "Comment changed";

export class SetCommentVerifiedUseCase {
	constructor(private readonly commentRepo: ICommentRepository) {}

	/**
	 * Gives or removes the seal as asked, whatever the screen it was asked from
	 * shows by now. Giving it takes the text the moderator saw: the seal never
	 * goes to another one. Moderator-gated by the caller.
	 */
	async execute(
		commentId: string,
		moderatorUsername: string,
		verified: boolean,
		seenText?: string,
	): Promise<Comment> {
		const comment = await this.commentRepo.findById(commentId);
		if (!comment) throw new Error("Comment not found");
		if (!verified) {
			const cleared = await this.commentRepo.setVerified(
				commentId,
				false,
				null,
			);
			if (!cleared) throw new Error("Comment not found");
			return cleared;
		}
		if (typeof seenText !== "string" || !sameText(comment.text, seenText)) {
			throw new Error(COMMENT_CHANGED_ERROR);
		}
		const sealed = await this.commentRepo.setVerified(
			commentId,
			true,
			moderatorUsername,
			comment.text,
		);
		if (!sealed) throw new Error(COMMENT_CHANGED_ERROR);
		return sealed;
	}
}

/** Error thrown when un-hiding a comment cascade-hidden by an account disable. */
export const UNHIDE_ACCOUNT_DISABLED_ERROR =
	"Cannot unhide account-disabled comment";

export class SetCommentHiddenUseCase {
	constructor(private readonly commentRepo: ICommentRepository) {}

	/**
	 * Soft-hide or un-hide a comment. Moderator-gated by the caller.
	 *
	 * Un-hiding a comment that was cascade-hidden by an account disable is
	 * refused — that comment should only reappear when the account itself is
	 * re-enabled, not piece by piece.
	 */
	async execute(
		commentId: string,
		hidden: boolean,
		moderatorUsername: string,
	): Promise<Comment> {
		const comment = await this.commentRepo.findById(commentId);
		if (!comment) throw new Error("Comment not found");
		if (!hidden && comment.hiddenReason === "account-disabled") {
			throw new Error(UNHIDE_ACCOUNT_DISABLED_ERROR);
		}
		const updated = await this.commentRepo.setHidden(
			commentId,
			hidden,
			hidden ? moderatorUsername : null,
			hidden ? "moderator" : null,
		);
		if (!updated) throw new Error("Failed to set hidden state");
		return updated;
	}
}

export class ClearReportsUseCase {
	constructor(private readonly reportRepo: ICommentReportRepository) {}

	async execute(
		commentId: string,
	): Promise<{ commentId: string; cleared: number }> {
		const cleared = await this.reportRepo.clearReportsForComment(commentId);
		return { commentId, cleared };
	}
}

export class GetUserCommentsUseCase {
	constructor(private readonly commentRepo: ICommentRepository) {}

	async execute(username: string): Promise<Comment[]> {
		const comments = await this.commentRepo.findByUsername(username);
		return comments;
	}
}

export class GetAllCommentsUseCase {
	constructor(private readonly commentRepo: ICommentRepository) {}

	async execute(): Promise<Comment[]> {
		const comments = await this.commentRepo.findAll();
		return comments;
	}
}
