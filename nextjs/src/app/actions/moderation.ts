"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { MongoCommentReportRepository } from "@/infrastructure/repositories/MongoCommentReportRepository";
import { MongoCommentRepository } from "@/infrastructure/repositories/MongoCommentRepository";
import {
	ClearReportsUseCase,
	SetCommentVerifiedUseCase,
	SetCommentHiddenUseCase,
	COMMENT_CHANGED_ERROR,
} from "@/application/use-cases/CommentUseCases";
import type { Comment } from "@/domain/entities/Comment";
import { logger } from "@/lib/logger";
import type { ActionResult } from "./comments";

function authError(): ActionResult<never> {
	return { ok: false, error: "Unauthorized" };
}

function appError(err: unknown, fallback: string): ActionResult<never> {
	if (err instanceof Error) return { ok: false, error: err.message };
	return { ok: false, error: fallback };
}

/**
 * Drop all reports on a flagged comment. Moderator-only.
 * Replaces axios.delete(/api/moderation/reports/:id).
 *
 * Reports live in the CommentReport collection (Phase 9.2) — clearing is
 * a deleteMany on commentId, no parent doc mutation required.
 */
export async function clearReportsAction(
	commentId: string,
): Promise<ActionResult<{ _id: string; cleared: number }>> {
	const session = await auth();
	if (!session?.user) return authError();
	if (!session.user.moderator) return { ok: false, error: "Forbidden" };

	try {
		const useCase = new ClearReportsUseCase(new MongoCommentReportRepository());
		const result = await useCase.execute(commentId);

		logger.info(
			{
				actor: session.user.email,
				commentId,
				cleared: result.cleared,
				action: "clear_reports",
			},
			"comment reports cleared",
		);

		revalidatePath("/admin/moderation", "page");
		return {
			ok: true,
			data: { _id: result.commentId, cleared: result.cleared },
		};
	} catch (err) {
		logger.error(
			{ err, action: "clearReportsAction", commentId },
			"clear reports failed",
		);
		return appError(err, "Erro ao limpar relatórios.");
	}
}

/**
 * Give or remove the admin-verified seal, as asked. `seenText` is the text on
 * the moderator's screen; when it is no longer the stored one, verifying
 * answers "Changed". Records the moderator's username + timestamp when
 * verifying; clears them on unverify.
 */
export async function setCommentVerifiedAction(
	commentId: string,
	verified: boolean,
	seenText?: string,
): Promise<ActionResult<Comment>> {
	const session = await auth();
	if (!session?.user) return authError();
	if (!session.user.moderator) return { ok: false, error: "Forbidden" };
	if (typeof verified !== "boolean")
		return { ok: false, error: "verified inválido" };

	try {
		const useCase = new SetCommentVerifiedUseCase(new MongoCommentRepository());
		const updated = await useCase.execute(
			commentId,
			session.user.username,
			verified,
			seenText,
		);

		logger.info(
			{
				actor: session.user.email,
				commentId,
				verified: updated.verified,
				action: "set_comment_verified",
			},
			"comment verified state changed",
		);

		revalidatePath("/admin/moderation", "page");
		return { ok: true, data: updated };
	} catch (err) {
		if (err instanceof Error && err.message === COMMENT_CHANGED_ERROR) {
			return { ok: false, error: "Changed" };
		}
		logger.error(
			{ err, action: "setCommentVerifiedAction", commentId },
			"set verified failed",
		);
		return appError(err, "Erro ao atualizar verificação.");
	}
}

/**
 * Soft-hide / un-hide a comment. Moderator-only. A hidden comment stays
 * stored but disappears from every public read path; the author still sees
 * it in their own profile.
 */
export async function setCommentHiddenAction(
	commentId: string,
	hidden: boolean,
): Promise<ActionResult<Comment>> {
	const session = await auth();
	if (!session?.user) return authError();
	if (!session.user.moderator) return { ok: false, error: "Forbidden" };

	try {
		const useCase = new SetCommentHiddenUseCase(new MongoCommentRepository());
		const updated = await useCase.execute(
			commentId,
			hidden,
			session.user.username,
		);

		logger.info(
			{
				actor: session.user.email,
				commentId,
				hidden,
				action: "set_comment_hidden",
			},
			"comment hidden state changed",
		);

		revalidatePath("/admin/moderation", "page");
		return { ok: true, data: updated };
	} catch (err) {
		logger.error(
			{ err, action: "setCommentHiddenAction", commentId },
			"set comment hidden failed",
		);
		return appError(err, "Erro ao ocultar comentário.");
	}
}
