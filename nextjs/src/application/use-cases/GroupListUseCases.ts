/** What the list of groups says beyond the groups themselves. */
import { ICommentRepository } from "@/domain/repositories/ICommentRepository";
import { ICommunityFollowRepository } from "@/domain/repositories/ICommunityFollowRepository";
import { ICommunityMembershipRepository } from "@/domain/repositories/ICommunityMembershipRepository";
import { ICommunityRepository } from "@/domain/repositories/ICommunityRepository";
import { IUserRepository } from "@/domain/repositories/IUserRepository";
import { Community } from "@/domain/entities/Community";

export class LastCommentByGroupUseCase {
	constructor(
		private readonly commentRepo: ICommentRepository,
		private readonly membershipRepo: ICommunityMembershipRepository,
		private readonly userRepo: IUserRepository,
	) {}

	/**
	 * ISO date of the newest comment of each group, by community id: written by
	 * someone who participates and not hidden. A group without one is absent.
	 */
	async execute(communityIds: string[]): Promise<Record<string, string>> {
		const members =
			await this.membershipRepo.approvedUserIdsByCommunity(communityIds);
		const userIds = [...new Set(Object.values(members).flat())];
		if (userIds.length === 0) return {};
		const users = await this.userRepo.findManyByIds(userIds);
		const names = new Map(users.map((user) => [user._id, user.username]));
		const latest = await this.commentRepo.lastCreatedAtByUsernames(
			users.map((user) => user.username).filter(Boolean),
		);

		const byGroup: Record<string, string> = {};
		for (const [communityId, ids] of Object.entries(members)) {
			// ISO dates in one zone sort as text.
			const dates = ids
				.map((id) => latest[names.get(id) ?? ""])
				.filter(Boolean)
				.sort();
			const newest = dates[dates.length - 1];
			if (newest) byGroup[communityId] = newest;
		}
		return byGroup;
	}
}

export interface MyGroup {
	community: Community;
	/** The group is on the person's list, which reading with it needs. */
	following: boolean;
	status: "none" | "pending" | "approved";
}

export class ListMyGroupsUseCase {
	constructor(
		private readonly communityRepo: ICommunityRepository,
		private readonly membershipRepo: ICommunityMembershipRepository,
		private readonly followRepo: ICommunityFollowRepository,
	) {}

	/** The groups on the person's list, then those they only asked to join. */
	async execute(userId: string): Promise<MyGroup[]> {
		const [followed, rows] = await Promise.all([
			this.followRepo.followedCommunityIds(userId),
			this.membershipRepo.listForUser(userId),
		]);
		const statuses = new Map(rows.map((row) => [row.communityId, row.status]));
		const ids = [...new Set([...followed, ...statuses.keys()])];
		const found = await this.communityRepo.findManyByIds(ids);
		const byId = new Map(found.map((group) => [group._id, group]));
		const onList = new Set(followed);

		return ids.flatMap((id) => {
			const community = byId.get(id);
			if (!community) return [];
			return [
				{
					community,
					following: onList.has(id),
					status: statuses.get(id) ?? "none",
				},
			];
		});
	}
}
