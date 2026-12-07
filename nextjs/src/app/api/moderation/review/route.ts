import { NextResponse } from "next/server";
import { MongoCommentRepository } from "@/infrastructure/repositories/MongoCommentRepository";
import { ListCommentsForReviewUseCase } from "@/application/use-cases/CommentUseCases";
import type { ReviewCursor } from "@/domain/entities/CommentReview";
import { isObjectIdHex } from "@/infrastructure/database/insert-many";
import {
	getSessionUser,
	forbidden,
	badRequest,
	serverError,
} from "@/lib/get-session";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export const dynamic = "force-dynamic";

/** `null` for the first page, `undefined` for a cursor that makes no sense. */
function readCursor(params: URLSearchParams): ReviewCursor | null | undefined {
	const group = params.get("cursorGroup");
	if (!group) return null;
	if (group !== "edited" && group !== "unsealed") return undefined;
	const at = params.get("cursorAt");
	const id = params.get("cursorId");
	if (!at && !id) return { group };
	const date = new Date(at ?? "");
	if (isNaN(date.getTime()) || !isObjectIdHex(id)) return undefined;
	return { group, after: { at: date, id: id.toLowerCase() } };
}

/**
 * Comments waiting for review. The only response that carries the text a
 * comment had when it was verified (besides the author's own data export).
 */
export async function GET(req: Request) {
	try {
		const user = await getSessionUser();
		if (!user?.moderator) return forbidden();

		const { searchParams } = new URL(req.url);
		const limit = Math.min(
			MAX_LIMIT,
			Math.max(
				1,
				parseInt(searchParams.get("limit") ?? String(DEFAULT_LIMIT), 10) ||
					DEFAULT_LIMIT,
			),
		);
		const cursor = readCursor(searchParams);
		if (cursor === undefined) return badRequest("Invalid cursor");

		const useCase = new ListCommentsForReviewUseCase(
			new MongoCommentRepository(),
		);
		return NextResponse.json(await useCase.execute({ cursor, limit }), {
			headers: { "Cache-Control": "private, no-store" },
		});
	} catch (err) {
		return serverError(err);
	}
}
