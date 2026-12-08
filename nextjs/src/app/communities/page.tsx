import { auth } from "@/lib/auth";
import { MongoCommunityRepository } from "@/infrastructure/repositories/MongoCommunityRepository";
import { MongoCommunityMembershipRepository } from "@/infrastructure/repositories/MongoCommunityMembershipRepository";
import { MongoCommunityFollowRepository } from "@/infrastructure/repositories/MongoCommunityFollowRepository";
import { MongoUserRepository } from "@/infrastructure/repositories/MongoUserRepository";
import { ListMyGroupsUseCase } from "@/application/use-cases/GroupListUseCases";
import { COMMUNITIES_TUTORIAL_NAME } from "@/lib/tutorial-config";
import type { MyListedGroup } from "@/lib/public-community";
import CommunitiesClient from "./CommunitiesClient";
import { toListedCommunities } from "./listed-groups";

const PAGE_SIZE = 24;

/** The viewer's groups, as rows of the list. */
async function listMyGroups(email: string): Promise<MyListedGroup[]> {
	const viewer = await new MongoUserRepository().findByEmail(email);
	if (!viewer?._id) return [];
	const groups = await new ListMyGroupsUseCase(
		new MongoCommunityRepository(),
		new MongoCommunityMembershipRepository(),
		new MongoCommunityFollowRepository(),
	).execute(viewer._id);
	const listed = await toListedCommunities(
		groups.map((group) => group.community),
	);
	return listed.map((community, index) => ({
		...community,
		following: groups[index].following,
		status: groups[index].status,
	}));
}

export default async function CommunitiesPage() {
	const session = await auth();
	const result = await new MongoCommunityRepository().list({
		page: 1,
		pageSize: PAGE_SIZE,
	});
	const [initialItems, myGroups] = await Promise.all([
		toListedCommunities(result.items),
		session?.user?.email ? listMyGroups(session.user.email) : [],
	]);

	const viewer = session?.user
		? {
				name: session.user.name ?? session.user.username,
				username: session.user.username,
				email: session.user.email,
				moderator: session.user.moderator,
			}
		: null;

	const tutorialAlreadyCompleted =
		session?.user?.tutorialsCompleted?.includes(COMMUNITIES_TUTORIAL_NAME) ??
		false;

	return (
		<CommunitiesClient
			initialItems={initialItems}
			initialTotal={result.total}
			myGroups={myGroups}
			viewer={viewer}
			tutorialAlreadyCompleted={tutorialAlreadyCompleted}
			madeAt={Date.now()}
		/>
	);
}

export const dynamic = "force-dynamic";

export const metadata = {
	title: "Grupos",
	description: "Grupos para ler a Bíblia juntos.",
};
