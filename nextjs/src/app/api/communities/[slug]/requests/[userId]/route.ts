import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { serverError } from "@/lib/get-session";
import { MongoCommunityRepository } from "@/infrastructure/repositories/MongoCommunityRepository";
import { MongoCommunityMembershipRepository } from "@/infrastructure/repositories/MongoCommunityMembershipRepository";
import { MongoUserRepository } from "@/infrastructure/repositories/MongoUserRepository";
import { MongoCommunityFollowRepository } from "@/infrastructure/repositories/MongoCommunityFollowRepository";
import { MongoNotificationRepository } from "@/infrastructure/repositories/MongoNotificationRepository";
import {
	ApproveMemberUseCase,
	RejectMemberUseCase,
} from "@/application/use-cases/CommunityUseCases";

export const dynamic = "force-dynamic";

async function actorId(): Promise<string | null> {
	const session = await auth();
	if (!session?.user?.email) return null;
	const u = await new MongoUserRepository().findByEmail(session.user.email);
	return u?._id ?? null;
}

function mapError(err: unknown) {
	const msg = err instanceof Error ? err.message : "Unknown";
	if (msg.includes("não encontrada")) {
		return NextResponse.json({ error: "Not found" }, { status: 404 });
	}
	if (msg.includes("moderador")) {
		return NextResponse.json({ error: "Forbidden" }, { status: 403 });
	}
	return serverError(err);
}

/** POST = approve the join request. */
export async function POST(
	_req: Request,
	{ params }: { params: Promise<{ slug: string; userId: string }> },
) {
	const actor = await actorId();
	if (!actor) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}
	const { slug, userId } = await params;
	try {
		const r = await new ApproveMemberUseCase(
			new MongoCommunityRepository(),
			new MongoCommunityMembershipRepository(),
			new MongoCommunityFollowRepository(),
			new MongoUserRepository(),
			new MongoNotificationRepository(),
		).execute({
			slug: slug.toLowerCase(),
			actorId: actor,
			targetUserId: userId,
		});
		return NextResponse.json({ ok: true, changed: r.changed });
	} catch (err) {
		return mapError(err);
	}
}

/** DELETE = reject the join request. */
export async function DELETE(
	_req: Request,
	{ params }: { params: Promise<{ slug: string; userId: string }> },
) {
	const actor = await actorId();
	if (!actor) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}
	const { slug, userId } = await params;
	try {
		await new RejectMemberUseCase(
			new MongoCommunityRepository(),
			new MongoCommunityMembershipRepository(),
		).execute({
			slug: slug.toLowerCase(),
			actorId: actor,
			targetUserId: userId,
		});
		return NextResponse.json({ ok: true });
	} catch (err) {
		return mapError(err);
	}
}
