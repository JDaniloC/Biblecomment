import type { Discussion } from "@/domain/entities/Discussion";
import { CommentModel } from "@/infrastructure/database/models/CommentModel";
import { DiscussionModel } from "@/infrastructure/database/models/DiscussionModel";
import { maskHiddenComment } from "@/lib/hidden-comment";

/**
 * Where a thread from before discussions were linked to a comment may hold its
 * text. There is no id to follow, so the text itself identifies the comment.
 */
function unlinkedCopies(d: Discussion): string[] {
	return d.commentId ? [] : [d.commentText, d.verseText].filter(Boolean);
}

/**
 * Every read of discussions that will be shown goes through here, with at most
 * two comment queries for the whole list. The moderator backup reads the stored
 * data instead.
 */
export async function maskHiddenComments(
	discussions: Discussion[],
): Promise<Discussion[]> {
	const ids = discussions.flatMap((d) => (d.commentId ? [d.commentId] : []));
	const copies = discussions.flatMap(unlinkedCopies);
	const [linked, matching] = await Promise.all([
		ids.length > 0
			? CommentModel.find({ _id: { $in: ids } }, { hiddenAt: 1 }).lean()
			: [],
		copies.length > 0
			? CommentModel.find(
					{ hiddenAt: { $ne: null }, text: { $in: copies } },
					{ text: 1 },
				).lean()
			: [],
	]);
	const hiddenById = new Map(
		linked.map((c) => [String(c._id), Boolean(c.hiddenAt)]),
	);
	const hiddenTexts = new Set(matching.map((c) => c.text));

	/** A comment that still exists decides; otherwise what the thread knows. */
	const isHidden = (d: Discussion) =>
		hiddenById.get(d.commentId ?? "") ??
		(Boolean(d.commentRemovedWhileHidden) ||
			unlinkedCopies(d).some((text) => hiddenTexts.has(text)));

	return discussions.map((d) => (isHidden(d) ? maskHiddenComment(d) : d));
}

/**
 * Called before a comment is deleted. If it is hidden, the discussions holding
 * its text record that. The copies themselves are not touched.
 */
export async function keepMaskedAfterRemoval(commentId: string): Promise<void> {
	const hidden = await CommentModel.findOne(
		{ _id: commentId, hiddenAt: { $ne: null } },
		{ text: 1 },
	).lean();
	if (!hidden) return;
	await DiscussionModel.updateMany(
		{
			$or: [
				{ commentId: hidden._id },
				{
					commentId: null,
					$or: [{ commentText: hidden.text }, { verseText: hidden.text }],
				},
			],
		},
		{ $set: { commentRemovedWhileHidden: true } },
		// Nothing a reader sees changes, so neither does the thread's date.
		{ timestamps: false },
	);
}
