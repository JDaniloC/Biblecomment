import { GetReadingGroupUseCase } from "@/application/use-cases/CommunityUseCases";
import { MongoCommentLikeRepository } from "@/infrastructure/repositories/MongoCommentLikeRepository";
import { MongoCommunityFollowRepository } from "@/infrastructure/repositories/MongoCommunityFollowRepository";
import { MongoCommunityMembershipRepository } from "@/infrastructure/repositories/MongoCommunityMembershipRepository";
import { MongoCommunityRepository } from "@/infrastructure/repositories/MongoCommunityRepository";
import { MongoUserRepository } from "@/infrastructure/repositories/MongoUserRepository";

/**
 * The group named by `?community=` on a comment request, and the usernames
 * whose comments are its notes.
 */
export function findReadingGroup(req: Request, viewerId?: string) {
	return new GetReadingGroupUseCase(
		new MongoCommunityRepository(),
		new MongoCommunityMembershipRepository(),
		new MongoCommunityFollowRepository(),
		new MongoUserRepository(),
	).execute({
		slug: new URL(req.url).searchParams.get("community"),
		viewerId,
	});
}

/**
 * Batch-fetch like stats for the given comment ids on behalf of a viewer.
 *
 * The caller serializes comments into the wire shape and uses the returned
 * Map / Set to fill `likeCount` and `likedByMe`. Single round-trip per
 * dimension — no per-comment query.
 *
 * Anonymous viewer (viewerUserId = undefined): likedByMe is always false.
 */
export async function buildLikeStats(
	commentIds: string[],
	viewerUserId?: string,
): Promise<{
	countByCommentId: Map<string, number>;
	likedByViewer: Set<string>;
}> {
	if (commentIds.length === 0) {
		return { countByCommentId: new Map(), likedByViewer: new Set() };
	}
	const repo = new MongoCommentLikeRepository();
	const [counts, liked] = await Promise.all([
		repo.countByComment(commentIds),
		viewerUserId
			? repo.whichLiked(viewerUserId, commentIds)
			: Promise.resolve(new Set<string>()),
	]);
	return { countByCommentId: counts, likedByViewer: liked };
}
