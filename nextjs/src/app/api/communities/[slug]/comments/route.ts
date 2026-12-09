import { NextResponse } from "next/server";
import { MongoCommentRepository } from "@/infrastructure/repositories/MongoCommentRepository";
import { MongoCommunityRepository } from "@/infrastructure/repositories/MongoCommunityRepository";
import { MongoCommunityMembershipRepository } from "@/infrastructure/repositories/MongoCommunityMembershipRepository";
import { MongoUserRepository } from "@/infrastructure/repositories/MongoUserRepository";
import { ListCommunityCommentsUseCase } from "@/application/use-cases/CommentUseCases";
import { toPageNumber } from "@/lib/address-numbers";

const PAGE_SIZE = 20;

export const dynamic = "force-dynamic";

/**
 * Paginated comments by approved members of this community, newest-first.
 * plan_community: linkage is derived from `CommunityMembership` (status =
 * approved), not from a `communitySlug` tag on the Comment doc.
 */
export async function GET(
	req: Request,
	{ params }: { params: Promise<{ slug: string }> },
) {
	const { slug } = await params;
	const url = new URL(req.url);
	const page = toPageNumber(url.searchParams.get("page"));
	const q = url.searchParams.get("q") ?? undefined;
	const result = await new ListCommunityCommentsUseCase(
		new MongoCommentRepository(),
		new MongoCommunityRepository(),
		new MongoCommunityMembershipRepository(),
		new MongoUserRepository(),
	).execute(slug.toLowerCase(), page, PAGE_SIZE, { q });

	const items = result.items.map((c) => ({
		_id: c._id,
		text: c.text,
		username: c.username,
		bookReference: c.bookReference,
		onTitle: c.onTitle,
		tags: c.tags,
		createdAt: c.createdAt?.toISOString() ?? null,
		verseId: c.verseId,
		authorEmailVerified: c.authorEmailVerified,
	}));
	// The list follows who participates at this moment, so no cache keeps it.
	return NextResponse.json(
		{ items, total: result.total, page, pageSize: PAGE_SIZE },
		{ headers: { "Cache-Control": "private, no-store" } },
	);
}
