import { NextResponse } from "next/server";
import {
	getActiveSessionUser,
	serverError,
	unauthorized,
} from "@/lib/get-session";
import { EmailNotVerifiedError } from "@/lib/auth-guards";
import { MongoCommunityRepository } from "@/infrastructure/repositories/MongoCommunityRepository";
import { MongoCommunityMembershipRepository } from "@/infrastructure/repositories/MongoCommunityMembershipRepository";
import { MongoUserRepository } from "@/infrastructure/repositories/MongoUserRepository";
import { MongoNotificationRepository } from "@/infrastructure/repositories/MongoNotificationRepository";
import { RequestJoinCommunityUseCase } from "@/application/use-cases/CommunityUseCases";

export const dynamic = "force-dynamic";

/**
 * POST = request to join; answers where the person stands (`pending`, or
 * `approved` when already in), and 403 until the e-mail is confirmed.
 * DELETE = cancel request / leave; the creator stays.
 */
export async function POST(
	_req: Request,
	{ params }: { params: Promise<{ slug: string }> },
) {
	const user = await getActiveSessionUser();
	if (!user) return unauthorized();
	const { slug } = await params;
	try {
		const result = await new RequestJoinCommunityUseCase(
			new MongoCommunityRepository(),
			new MongoCommunityMembershipRepository(),
			new MongoUserRepository(),
			new MongoNotificationRepository(),
		).execute({ slug: slug.toLowerCase(), userId: user.id });
		return NextResponse.json(result);
	} catch (err) {
		if (err instanceof EmailNotVerifiedError) {
			return NextResponse.json({ error: err.message }, { status: 403 });
		}
		const msg = err instanceof Error ? err.message : "Unknown";
		if (msg.includes("não encontrada")) {
			return NextResponse.json({ error: "Not found" }, { status: 404 });
		}
		return serverError(err);
	}
}

export async function DELETE(
	_req: Request,
	{ params }: { params: Promise<{ slug: string }> },
) {
	const user = await getActiveSessionUser();
	if (!user) return unauthorized();
	const { slug } = await params;
	try {
		const communities = new MongoCommunityRepository();
		const memberships = new MongoCommunityMembershipRepository();
		const c = await communities.findBySlug(slug.toLowerCase());
		if (!c || !c._id) {
			return NextResponse.json({ error: "Not found" }, { status: 404 });
		}
		if (c.createdBy === user.id) {
			return NextResponse.json(
				{ error: "Quem criou o grupo não pode sair dele." },
				{ status: 403 },
			);
		}
		// One atomic find-and-delete against the (userId, communityId)
		// unique index: the status we decrement on is the one the row had
		// when it was removed, so an approval racing the leave can't leave
		// memberCount one too high.
		const prev = await memberships.removeReturningStatus(user.id, c._id);
		if (prev === "approved") {
			await communities.incrementMemberCount(c._id, -1);
		}
		return NextResponse.json({
			removed: prev !== null,
			wasApproved: prev === "approved",
		});
	} catch (err) {
		return serverError(err);
	}
}
