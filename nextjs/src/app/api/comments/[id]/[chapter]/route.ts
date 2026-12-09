import { NextResponse } from "next/server";
import { MongoCommentRepository } from "@/infrastructure/repositories/MongoCommentRepository";
import { MongoVerseRepository } from "@/infrastructure/repositories/MongoVerseRepository";
import { GetVerseCommentsUseCase } from "@/application/use-cases/CommentUseCases";
import { toPassageNumber } from "@/lib/address-numbers";
import { badRequest, serverError } from "@/lib/get-session";

type Params = { id: string; chapter: string };

export const dynamic = "force-dynamic";

export async function GET(
	_req: Request,
	{ params }: { params: Promise<Params> },
) {
	try {
		const { id: abbrev, chapter } = await params;
		const chapterNum = toPassageNumber(chapter);
		if (chapterNum === null) return badRequest("Invalid chapter");

		const verseRepo = new MongoVerseRepository();
		const verses = await verseRepo.findByAbbrevAndChapter(abbrev, chapterNum);

		const commentRepo = new MongoCommentRepository();
		const useCase = new GetVerseCommentsUseCase(commentRepo);

		const perVerse = await Promise.all(
			verses.flatMap(({ _id }) => (_id ? [useCase.execute(_id)] : [])),
		);
		const comments = perVerse.flat();

		return NextResponse.json({
			titleComments: comments.filter((comment) => comment.onTitle),
			verseComments: comments.filter((comment) => !comment.onTitle),
		});
	} catch (err) {
		return serverError(err);
	}
}
