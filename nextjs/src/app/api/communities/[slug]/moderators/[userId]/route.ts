import { NextResponse } from "next/server";
import {
	getActiveSessionUser,
	serverError,
	unauthorized,
} from "@/lib/get-session";
import { MongoCommunityRepository } from "@/infrastructure/repositories/MongoCommunityRepository";
import { MongoCommunityMembershipRepository } from "@/infrastructure/repositories/MongoCommunityMembershipRepository";
import { MongoUserRepository } from "@/infrastructure/repositories/MongoUserRepository";
import { MongoNotificationRepository } from "@/infrastructure/repositories/MongoNotificationRepository";
import { SetModeratorUseCase } from "@/application/use-cases/CommunityUseCases";

export const dynamic = "force-dynamic";

function mapError(err: unknown) {
	const msg = err instanceof Error ? err.message : "Unknown";
	if (msg.includes("não encontrada")) {
		return NextResponse.json({ error: "Not found" }, { status: 404 });
	}
	if (msg.includes("criador")) {
		return NextResponse.json({ error: "Forbidden" }, { status: 403 });
	}
	return serverError(err);
}

async function setModerator(
	slug: string,
	targetUserId: string,
	makeModerator: boolean,
) {
	const actor = await getActiveSessionUser();
	if (!actor) return unauthorized();
	try {
		await new SetModeratorUseCase(
			new MongoCommunityRepository(),
			new MongoCommunityMembershipRepository(),
			new MongoUserRepository(),
			new MongoNotificationRepository(),
		).execute({
			slug: slug.toLowerCase(),
			actorId: actor.id,
			targetUserId,
			makeModerator,
		});
		return NextResponse.json({ ok: true });
	} catch (err) {
		return mapError(err);
	}
}

/** POST = promote an approved participant to moderator (creator only). */
export async function POST(
	_req: Request,
	{ params }: { params: Promise<{ slug: string; userId: string }> },
) {
	const { slug, userId } = await params;
	return setModerator(slug, userId, true);
}

/** DELETE = demote moderator (creator only). */
export async function DELETE(
	_req: Request,
	{ params }: { params: Promise<{ slug: string; userId: string }> },
) {
	const { slug, userId } = await params;
	return setModerator(slug, userId, false);
}
