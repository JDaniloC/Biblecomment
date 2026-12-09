import { NextResponse } from "next/server";
import { GetVerseCitationsUseCase } from "@/application/use-cases/GetVerseCitationsUseCase";
import { MongoCitationRepository } from "@/infrastructure/repositories/MongoCitationRepository";
import { MongoCommentRepository } from "@/infrastructure/repositories/MongoCommentRepository";
import { MongoVerseRepository } from "@/infrastructure/repositories/MongoVerseRepository";
import { toPassageNumber } from "@/lib/address-numbers";
import { badRequest, serverError } from "@/lib/get-session";

type Params = { abbrev: string; chapter: string; verse: string };

// No `fetchCache = "force-no-store"` here: it would also bypass the cached index.
export const dynamic = "force-dynamic";

/** Comments of other places that cite this verse. Public, like the comments. */
export async function GET(
	_req: Request,
	{ params }: { params: Promise<Params> },
) {
	try {
		const { abbrev, chapter, verse } = await params;
		const chapterNum = toPassageNumber(chapter);
		const verseNum = toPassageNumber(verse);
		if (chapterNum === null || verseNum === null)
			return badRequest("Invalid params");

		const useCase = new GetVerseCitationsUseCase(
			new MongoCitationRepository(),
			new MongoCommentRepository(),
			new MongoVerseRepository(),
		);
		return NextResponse.json({
			citations: await useCase.execute(
				abbrev.toLowerCase(),
				chapterNum,
				verseNum,
			),
		});
	} catch (err) {
		return serverError(err);
	}
}
