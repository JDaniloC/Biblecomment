import { NextResponse } from "next/server";
import {
	getActiveSessionUser,
	serverError,
	unauthorized,
} from "@/lib/get-session";
import { MongoCommunityRepository } from "@/infrastructure/repositories/MongoCommunityRepository";
import { MongoCommunityFollowRepository } from "@/infrastructure/repositories/MongoCommunityFollowRepository";
import {
	FollowCommunityUseCase,
	UnfollowCommunityUseCase,
} from "@/application/use-cases/CommunityUseCases";

export const dynamic = "force-dynamic";

/**
 * Follow / unfollow a community.
 *
 * plan_community follow-up: distinct from membership. Anyone can follow,
 * no moderation hop. The follow list drives the active-community
 * selector in the AppHeader profile dropdown.
 */

export async function POST(
	_req: Request,
	{ params }: { params: Promise<{ slug: string }> },
) {
	const user = await getActiveSessionUser();
	if (!user) return unauthorized();
	const { slug } = await params;
	try {
		const result = await new FollowCommunityUseCase(
			new MongoCommunityRepository(),
			new MongoCommunityFollowRepository(),
		).execute({ slug: slug.toLowerCase(), userId: user.id });
		return NextResponse.json({
			following: true,
			alreadyFollowed: result.alreadyFollowed,
		});
	} catch (err) {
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
		const result = await new UnfollowCommunityUseCase(
			new MongoCommunityRepository(),
			new MongoCommunityFollowRepository(),
		).execute({ slug: slug.toLowerCase(), userId: user.id });
		return NextResponse.json({ following: false, didRemove: result.didRemove });
	} catch (err) {
		const msg = err instanceof Error ? err.message : "Unknown";
		if (msg.includes("não encontrada")) {
			return NextResponse.json({ error: "Not found" }, { status: 404 });
		}
		return serverError(err);
	}
}
