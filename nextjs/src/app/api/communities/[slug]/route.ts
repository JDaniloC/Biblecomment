import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
	badRequest,
	forbidden,
	getActiveSessionUser,
	notFound,
	serverError,
	unauthorized,
} from "@/lib/get-session";
import { MongoCommunityRepository } from "@/infrastructure/repositories/MongoCommunityRepository";
import { MongoCommunityMembershipRepository } from "@/infrastructure/repositories/MongoCommunityMembershipRepository";
import { MongoCommunityFollowRepository } from "@/infrastructure/repositories/MongoCommunityFollowRepository";
import { MongoUserRepository } from "@/infrastructure/repositories/MongoUserRepository";
import {
	DeleteCommunityUseCase,
	UpdateCommunityUseCase,
} from "@/application/use-cases/CommunityUseCases";
import { parseBody } from "@/lib/parse-body";
import { UpdateCommunitySchema } from "@/lib/schemas";
import { toPublicCommunity } from "@/lib/public-community";

export const dynamic = "force-dynamic";

/**
 * Use-case messages become the codebase's standard answers (404 "Not found",
 * 403 "Forbidden"), so clients branch on a stable contract.
 */
function mapError(err: unknown) {
	const message = err instanceof Error ? err.message : "";
	if (message.includes("não encontrada")) return notFound();
	if (message.includes("Apenas o criador")) return forbidden();
	if (message === "Invalid name") return badRequest(message);
	return serverError(err);
}

/** Detail endpoint. `isMember` is true for an approved participant. */
export async function GET(
	_req: Request,
	{ params }: { params: Promise<{ slug: string }> },
) {
	const { slug } = await params;
	const communityRepo = new MongoCommunityRepository();
	const community = await communityRepo.findBySlug(slug.toLowerCase());
	if (!community) {
		return NextResponse.json({ error: "Not found" }, { status: 404 });
	}

	const session = await auth();
	let isMember = false;
	if (session?.user?.email) {
		const userRepo = new MongoUserRepository();
		const viewer = await userRepo.findByEmail(session.user.email);
		if (viewer?._id && community._id) {
			const status = await new MongoCommunityMembershipRepository().getStatus(
				viewer._id,
				community._id,
			);
			isMember = status === "approved";
		}
	}
	return NextResponse.json({
		community: toPublicCommunity(community),
		isMember,
	});
}

/**
 * New name and description, for the creator and site moderators; answers the
 * community in its public shape. 401 unauth, 400 bad input, 403 anyone else,
 * 404 missing.
 */
export async function PATCH(
	req: Request,
	{ params }: { params: Promise<{ slug: string }> },
) {
	const user = await getActiveSessionUser();
	if (!user) return unauthorized();
	const body = await parseBody(req, UpdateCommunitySchema);
	if (!body.ok) return body.response;
	const { slug } = await params;
	try {
		const community = await new UpdateCommunityUseCase(
			new MongoCommunityRepository(),
		).execute({
			slug: slug.toLowerCase(),
			actorId: user.id,
			actorIsSiteModerator: user.moderator,
			name: body.data.name,
			description: body.data.description,
		});
		return NextResponse.json({ community: toPublicCommunity(community) });
	} catch (err) {
		return mapError(err);
	}
}

/**
 * Creator-only delete. Cascades memberships + follows; comments stay
 * (they're anchored to verses and just lose the community-prioritization
 * pivot). 401 unauth, 403 non-creator, 404 missing.
 */
export async function DELETE(
	_req: Request,
	{ params }: { params: Promise<{ slug: string }> },
) {
	const user = await getActiveSessionUser();
	if (!user) return unauthorized();
	const { slug } = await params;

	const useCase = new DeleteCommunityUseCase(
		new MongoCommunityRepository(),
		new MongoCommunityMembershipRepository(),
		new MongoCommunityFollowRepository(),
	);
	try {
		const result = await useCase.execute({
			slug: slug.toLowerCase(),
			actorId: user.id,
		});
		return NextResponse.json({ ok: true, ...result });
	} catch (err) {
		return mapError(err);
	}
}
