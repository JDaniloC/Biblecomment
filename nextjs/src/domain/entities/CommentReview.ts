import type { Comment } from "./Comment";

/**
 * A comment waiting for a moderator. The text that had been verified is not part
 * of `Comment`, so it only reaches who asks for it by name: the moderation queue
 * and the author's own data export.
 */
export interface CommentForReview {
	comment: Comment;
	/** Set when an edit removed the seal: the text as it was when verified. */
	textWhenVerified?: string;
	/** When that edit removed the seal. */
	editedAt?: Date;
}

/** Where the next page starts. The comments that lost a seal come first. */
export interface ReviewCursor {
	group: "edited" | "unsealed";
	/** The last comment returned; absent = from the start of the group. */
	after?: { at: Date; id: string };
}

export interface ReviewPage {
	items: CommentForReview[];
	nextCursor: ReviewCursor | null;
	/** Every comment waiting, and how many of them lost a seal. */
	total: number;
	editedTotal: number;
}
