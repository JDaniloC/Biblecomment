import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { MongoCommunityRepository } from "@/infrastructure/repositories/MongoCommunityRepository";
import { MongoCommunityMembershipRepository } from "@/infrastructure/repositories/MongoCommunityMembershipRepository";
import { MongoCommunityFollowRepository } from "@/infrastructure/repositories/MongoCommunityFollowRepository";
import { MongoUserRepository } from "@/infrastructure/repositories/MongoUserRepository";
import { MongoCommentRepository } from "@/infrastructure/repositories/MongoCommentRepository";
import { ListCommunityCommentsUseCase } from "@/application/use-cases/CommentUseCases";
import { toPublicCommunity } from "@/lib/public-community";
import { canSeeMemberNames } from "@/lib/auth-guards";
import CommunityDetailClient from "./CommunityDetailClient";

const INITIAL_COMMENTS = 20;

interface PageProps {
	params: Promise<{ slug: string }>;
}

export default async function CommunityDetailPage({ params }: PageProps) {
	const { slug } = await params;
	const lowSlug = slug.toLowerCase();

	const communityRepo = new MongoCommunityRepository();
	const community = await communityRepo.findBySlug(lowSlug);
	if (!community) notFound();

	const session = await auth();
	let status: "none" | "pending" | "approved" = "none";
	let role: "member" | "moderator" = "member";
	let following = false;
	let isCreator = false;

	const userRepo = new MongoUserRepository();
	if (session?.user?.email) {
		const viewer = await userRepo.findByEmail(session.user.email);
		if (viewer?._id && community._id) {
			const [membership, follows] = await Promise.all([
				new MongoCommunityMembershipRepository().findOne(
					viewer._id,
					community._id,
				),
				new MongoCommunityFollowRepository().isFollowing(
					viewer._id,
					community._id,
				),
			]);
			status = membership?.status ?? "none";
			role = membership?.role ?? "member";
			following = follows;
			isCreator = community.createdBy === viewer._id;
		}
	}

	// Props reach the browser, so the creator is only looked up for who may see
	// the people of the community. Absent as well if that account is gone.
	let creatorUsername: string | undefined;
	if (canSeeMemberNames(session?.user ?? null, status)) {
		const [creator] = await userRepo.findManyByIds([community.createdBy]);
		creatorUsername = creator?.username;
	}

	const commentsResult = await new ListCommunityCommentsUseCase(
		new MongoCommentRepository(),
		communityRepo,
		new MongoCommunityMembershipRepository(),
		userRepo,
	).execute(lowSlug, 1, INITIAL_COMMENTS);
	const initialComments = commentsResult.items.map((c) => ({
		_id: c._id ?? "",
		text: c.text,
		username: c.username,
		bookReference: c.bookReference,
		onTitle: c.onTitle,
		tags: c.tags,
		createdAt: c.createdAt?.toISOString() ?? null,
		authorEmailVerified: c.authorEmailVerified,
	}));

	const viewer = session?.user
		? {
				name: session.user.name ?? session.user.username,
				username: session.user.username,
				email: session.user.email,
				moderator: session.user.moderator,
			}
		: null;

	return (
		<CommunityDetailClient
			community={toPublicCommunity(community)}
			initialStatus={status}
			initialRole={role}
			initialFollowing={following}
			isCreator={isCreator}
			creatorUsername={creatorUsername}
			viewer={viewer}
			initialComments={initialComments}
			initialCommentsTotal={commentsResult.total}
		/>
	);
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps) {
	const { slug } = await params;
	return {
		title: `/${slug} · Grupo`,
	};
}
