/** Server only: groups as the list shows them, on the page and in the API. */
import { LastCommentByGroupUseCase } from "@/application/use-cases/GroupListUseCases";
import type { Community } from "@/domain/entities/Community";
import { MongoCommentRepository } from "@/infrastructure/repositories/MongoCommentRepository";
import { MongoCommunityMembershipRepository } from "@/infrastructure/repositories/MongoCommunityMembershipRepository";
import { MongoUserRepository } from "@/infrastructure/repositories/MongoUserRepository";
import {
	toPublicCommunity,
	type ListedCommunity,
} from "@/lib/public-community";

export async function toListedCommunities(
	communities: Community[],
): Promise<ListedCommunity[]> {
	const latest = await new LastCommentByGroupUseCase(
		new MongoCommentRepository(),
		new MongoCommunityMembershipRepository(),
		new MongoUserRepository(),
	).execute(communities.map((community) => community._id ?? ""));

	return communities.map((community) => {
		const listed = toPublicCommunity(community);
		const lastCommentAt = latest[community._id ?? ""];
		return lastCommentAt ? { ...listed, lastCommentAt } : listed;
	});
}
