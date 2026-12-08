import { NextResponse } from "next/server";
import { MongoCommunityRepository } from "@/infrastructure/repositories/MongoCommunityRepository";
import { MongoCommunityMembershipRepository } from "@/infrastructure/repositories/MongoCommunityMembershipRepository";
import { MongoCommunityFollowRepository } from "@/infrastructure/repositories/MongoCommunityFollowRepository";
import {
	CREATOR_STAYS_MESSAGE,
	RemoveMemberUseCase,
} from "@/application/use-cases/CommunityUseCases";
import {
	forbidden,
	getActiveSessionUser,
	notFound,
	serverError,
	unauthorized,
} from "@/lib/get-session";

export const dynamic = "force-dynamic";

/**
 * DELETE — takes a participant out of the group; `RemoveMemberUseCase` says
 * who may. 401 unauth, 403 not allowed, 404 no such group or participant, 409
 * about the creator.
 */
export async function DELETE(
	_req: Request,
	{ params }: { params: Promise<{ slug: string; userId: string }> },
) {
	const user = await getActiveSessionUser();
	if (!user) return unauthorized();
	const { slug, userId } = await params;
	try {
		await new RemoveMemberUseCase(
			new MongoCommunityRepository(),
			new MongoCommunityMembershipRepository(),
			new MongoCommunityFollowRepository(),
		).execute({
			slug: slug.toLowerCase(),
			actorId: user.id,
			actorIsSiteModerator: user.moderator,
			targetUserId: userId,
		});
		return NextResponse.json({ ok: true });
	} catch (err) {
		const message = err instanceof Error ? err.message : "";
		if (message === CREATOR_STAYS_MESSAGE) {
			return NextResponse.json({ error: message }, { status: 409 });
		}
		if (message.includes("não encontrada")) return notFound();
		if (message.includes("moderador") || message.includes("criador")) {
			return forbidden();
		}
		return serverError(err);
	}
}
