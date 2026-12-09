import type { Community } from "@/domain/entities/Community";

/** A community as anyone receives it, in API answers and page props. */
export type PublicCommunity = Omit<Community, "createdBy">;

/** A row of the list of groups. */
export type ListedCommunity = PublicCommunity & {
	/** ISO date; absent while the group has no comment. */
	lastCommentAt?: string;
};

/** A row of the viewer's own groups: where they stand with it. */
export type MyListedGroup = ListedCommunity & {
	following: boolean;
	status: "none" | "pending" | "approved";
};

/**
 * Field by field on purpose: a field added to `Community` stays on the server
 * until it is listed here.
 */
export function toPublicCommunity(community: Community): PublicCommunity {
	return {
		_id: community._id,
		slug: community.slug,
		name: community.name,
		description: community.description,
		memberCount: community.memberCount,
		followerCount: community.followerCount,
		createdAt: community.createdAt,
		updatedAt: community.updatedAt,
	};
}
