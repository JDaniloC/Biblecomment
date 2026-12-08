import { NextResponse } from "next/server";
import { MongoCommunityRepository } from "@/infrastructure/repositories/MongoCommunityRepository";
import { MongoCommunityMembershipRepository } from "@/infrastructure/repositories/MongoCommunityMembershipRepository";
import { MongoUserRepository } from "@/infrastructure/repositories/MongoUserRepository";
import { ListCommunityMembersUseCase } from "@/application/use-cases/CommunityUseCases";
import {
	forbidden,
	getSessionUser,
	notFound,
	unauthorized,
} from "@/lib/get-session";
import { canSeeMemberNames } from "@/lib/auth-guards";

export const dynamic = "force-dynamic";

/**
 * GET — approved members of this community, enriched with username +
 * role + isCreator flag. Powers "Pessoas" and "Gerenciar" on the group's page.
 *
 * For approved members and site moderators (`canSeeMemberNames`): 401 signed
 * out, 404 unknown community, 403 anyone else.
 */
export async function GET(
	_req: Request,
	{ params }: { params: Promise<{ slug: string }> },
) {
	const viewer = await getSessionUser();
	if (!viewer) return unauthorized();

	const slug = (await params).slug.toLowerCase();
	const communities = new MongoCommunityRepository();
	const community = await communities.findBySlug(slug);
	if (!community?._id) return notFound();

	const memberships = new MongoCommunityMembershipRepository();
	const status = await memberships.getStatus(viewer.id, community._id);
	if (!canSeeMemberNames(viewer, status)) return forbidden();

	const members = await new ListCommunityMembersUseCase(
		communities,
		memberships,
		new MongoUserRepository(),
	).execute(slug);
	return NextResponse.json(
		{
			members: members.map((member) => ({
				userId: member.userId,
				username: member.username,
				role: member.role,
				isCreator: member.isCreator,
				joinedAt: member.joinedAt?.toISOString() ?? null,
				emailVerified: member.emailVerified,
			})),
		},
		{ headers: { "Cache-Control": "private, no-store" } },
	);
}
