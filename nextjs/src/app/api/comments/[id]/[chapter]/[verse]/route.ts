import { NextResponse } from "next/server";
import { MongoCommentRepository } from "@/infrastructure/repositories/MongoCommentRepository";
import { MongoVerseRepository } from "@/infrastructure/repositories/MongoVerseRepository";
import { GetVerseCommentsUseCase } from "@/application/use-cases/CommentUseCases";
import { toPassageNumber } from "@/lib/address-numbers";
import { badRequest, notFound, serverError } from "@/lib/get-session";

type Params = { id: string; chapter: string; verse: string };

export const dynamic = "force-dynamic";

export async function GET(
	_req: Request,
	{ params }: { params: Promise<Params> },
) {
	try {
		const { id: abbrev, chapter, verse } = await params;
		const chapterNum = toPassageNumber(chapter);
		const verseNum = toPassageNumber(verse);
		if (chapterNum === null || verseNum === null)
			return badRequest("Invalid params");

		const verseRepo = new MongoVerseRepository();
		const verseDoc = await verseRepo.findByAbbrevChapterVerse(
			abbrev,
			chapterNum,
			verseNum,
		);

		if (!verseDoc?._id) return notFound("Versículo não encontrado");

		const commentRepo = new MongoCommentRepository();
		const useCase = new GetVerseCommentsUseCase(commentRepo);
		const comments = await useCase.execute(verseDoc._id);

		const titleComments = comments.filter((comment) => comment.onTitle);
		const verseComments = comments.filter((comment) => !comment.onTitle);

		return NextResponse.json({ titleComments, verseComments });
	} catch (err) {
		return serverError(err);
	}
}
