import { NextResponse } from "next/server";
import { connectToDatabase } from "@/infrastructure/database/connection";
import { CommentModel } from "@/infrastructure/database/models/CommentModel";
import { VerseModel } from "@/infrastructure/database/models/VerseModel";
import { toPassageNumber } from "@/lib/address-numbers";
import { auth } from "@/lib/auth";
import { buildLikeStats, findReadingGroup } from "@/lib/comment-enrich";
import { badRequest, serverError } from "@/lib/get-session";
import { MongoDiscussionRepository } from "@/infrastructure/repositories/MongoDiscussionRepository";
import { partitionByApproved } from "@/lib/community-prioritization";

type Params = { abbrev: string; chapter: string; verse: string };

export const dynamic = "force-dynamic";

export async function GET(
	req: Request,
	{ params }: { params: Promise<Params> },
) {
	try {
		const { abbrev, chapter, verse } = await params;
		const chapterNum = toPassageNumber(chapter);
		const verseNum = toPassageNumber(verse);
		if (chapterNum === null || verseNum === null)
			return badRequest("Invalid params");

		await connectToDatabase();

		const verseDoc = await VerseModel.findOne({
			abbrev,
			chapter: chapterNum,
			verseNumber: verseNum,
		});
		if (!verseDoc) {
			return NextResponse.json({
				titleComments: [],
				prioritized: [],
				others: [],
			});
		}

		// Exclude soft-hidden comments — public per-verse read path.
		// `{ hiddenAt: null }` also matches legacy docs missing the field.
		const comments = await CommentModel.find({
			verseId: verseDoc._id,
			hiddenAt: null,
		})
			.sort({ createdAt: -1 })
			.lean();
		const session = await auth();
		const stats = await buildLikeStats(
			comments.map((c) => c._id.toString()),
			session?.user?.id,
		);
		const discCounts = await new MongoDiscussionRepository().countByCommentId(
			comments.map((c) => c._id.toString()),
		);

		const { group, usernames } = await findReadingGroup(req, session?.user?.id);

		const titleComments = comments
			.filter((c) => c.onTitle)
			.map((c) => ({
				_id: c._id.toString(),
				text: c.text,
				tags: c.tags,
				username: c.username,
				bookReference: c.bookReference,
				createdAt: c.createdAt,
				likeCount: stats.countByCommentId.get(c._id.toString()) ?? 0,
				likedByMe: stats.likedByViewer.has(c._id.toString()),
				verified: c.verified ?? false,
				verifiedBy: c.verifiedBy,
				fromGroup: usernames.has(c.username),
				onTitle: c.onTitle,
				discussionCount: discCounts.get(c._id.toString()) ?? 0,
			}));

		const verseComments = comments
			.filter((c) => !c.onTitle)
			.map((c) => ({
				_id: c._id.toString(),
				text: c.text,
				tags: c.tags,
				username: c.username,
				bookReference: c.bookReference,
				createdAt: c.createdAt,
				likeCount: stats.countByCommentId.get(c._id.toString()) ?? 0,
				likedByMe: stats.likedByViewer.has(c._id.toString()),
				verified: c.verified ?? false,
				verifiedBy: c.verifiedBy,
				fromGroup: usernames.has(c.username),
				verseId: c.verseId.toString(),
				onTitle: c.onTitle,
				discussionCount: discCounts.get(c._id.toString()) ?? 0,
			}));

		const { prioritized, others } = partitionByApproved(
			verseComments,
			usernames,
		);

		return NextResponse.json({ titleComments, prioritized, others, group });
	} catch (err) {
		return serverError(err);
	}
}
