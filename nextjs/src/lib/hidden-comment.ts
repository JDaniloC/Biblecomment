/**
 * A comment hidden by moderation (one by one, or with its author's account) is
 * not shown inside discussions. A discussion keeps its copy of the text stored
 * and masks it when read, so showing the comment again brings the text back.
 * Deleting a hidden comment leaves its discussions masked.
 */
import type { Discussion } from "@/domain/entities/Discussion";

export const HIDDEN_COMMENT_NOTICE =
	"Este comentário foi ocultado pela moderação.";

/** The discussion as read while the comment it is about is hidden. */
export function maskHiddenComment(discussion: Discussion): Discussion {
	return {
		...discussion,
		commentText: HIDDEN_COMMENT_NOTICE,
		// Older threads hold the copy here.
		verseText: "",
		quoteStart: undefined,
		quoteEnd: undefined,
		commentHidden: true,
	};
}
