import { NextResponse } from "next/server";
import { MongoCommentRepository } from "@/infrastructure/repositories/MongoCommentRepository";
import { GetAllCommentsPaginatedUseCase } from "@/application/use-cases/CommentUseCases";
import { toPageNumber } from "@/lib/address-numbers";
import { serverError } from "@/lib/get-session";

const PAGE_SIZE = 5;

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
	try {
		const { searchParams } = new URL(req.url);
		const page = toPageNumber(searchParams.get("pages"));

		const repo = new MongoCommentRepository();
		const useCase = new GetAllCommentsPaginatedUseCase(repo);
		return NextResponse.json(await useCase.execute(page, PAGE_SIZE));
	} catch (err) {
		return serverError(err);
	}
}
