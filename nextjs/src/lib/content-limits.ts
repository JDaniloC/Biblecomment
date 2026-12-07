/**
 * How big what people publish may be. The screens, the API schemas and the use
 * cases behind server actions and API routes all read the limits from here.
 *
 * The checks take `unknown`: what reaches the server is whatever JSON was sent.
 * There is no minimum here; the editors and request handlers ask for one where
 * they want it.
 */
import {
	COMMENT_MAX_LENGTH,
	COMMENT_TOO_LONG_MESSAGE,
	countedLength,
} from "./comment-sources";

/** Characters of a comment with its sources, which the maximum does not count. */
export const COMMENT_TEXT_MAX = 5000;
export const COMMENT_TAGS_MAX = 20;
export const COMMENT_TAG_MAX_LENGTH = 50;
export const DISCUSSION_TITLE_MAX = 140;
export const DISCUSSION_BODY_MAX = 1000;
export const ANSWER_TEXT_MAX = 1000;
const BOOK_ABBREV_MAX = 20;

/** Something its author has to change; the message is written to be read by them. */
export class ContentError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "ContentError";
	}
}

export function isFilledText(value: unknown): value is string {
	return typeof value === "string" && value.trim() !== "";
}

export function isCommentTooLong(text: string): boolean {
	// The first test spares scanning a text no source could make short enough.
	return (
		text.length > COMMENT_TEXT_MAX || countedLength(text) > COMMENT_MAX_LENGTH
	);
}

export function assertCommentContent(text: unknown, tags: unknown): void {
	if (typeof text !== "string") throw new ContentError("text é obrigatório");
	if (isCommentTooLong(text)) throw new ContentError(COMMENT_TOO_LONG_MESSAGE);
	const validTags =
		Array.isArray(tags) &&
		tags.length <= COMMENT_TAGS_MAX &&
		tags.every(
			(tag) => typeof tag === "string" && tag.length <= COMMENT_TAG_MAX_LENGTH,
		);
	if (!validTags) {
		throw new ContentError(
			`Use no máximo ${COMMENT_TAGS_MAX} categorias, com até ${COMMENT_TAG_MAX_LENGTH} caracteres cada.`,
		);
	}
}

/** The title as it is stored: a single line. */
export function toDiscussionTitle(title: string): string {
	return title.replace(/[\r\n]+/g, " ").trim();
}

/**
 * The title an edit form starts with. A thread from before titles starts from
 * its question, cut to what a title may be.
 */
export function titleToEdit(
	title: string | undefined,
	question: string,
): string {
	if (title?.trim()) return title;
	// The second step drops half of a character the cut may have split.
	return toDiscussionTitle(question)
		.slice(0, DISCUSSION_TITLE_MAX)
		.replace(/[\uD800-\uDBFF]$/u, "");
}

export function assertDiscussionContent(title: unknown, body: unknown): void {
	if (typeof title !== "string" || typeof body !== "string") {
		throw new ContentError("title e body são obrigatórios");
	}
	if (toDiscussionTitle(title).length > DISCUSSION_TITLE_MAX) {
		throw new ContentError(
			`O título pode ter no máximo ${DISCUSSION_TITLE_MAX} caracteres.`,
		);
	}
	if (body.length > DISCUSSION_BODY_MAX) {
		throw new ContentError(
			`O texto da discussão pode ter no máximo ${DISCUSSION_BODY_MAX} caracteres.`,
		);
	}
}

export function assertBookAbbrev(bookAbbrev: unknown): void {
	if (!isFilledText(bookAbbrev) || bookAbbrev.length > BOOK_ABBREV_MAX) {
		throw new ContentError("Livro inválido.");
	}
}

export function assertAnswerText(text: unknown): void {
	if (typeof text !== "string") throw new ContentError("text é obrigatório");
	if (text.length > ANSWER_TEXT_MAX) {
		throw new ContentError(
			`A resposta pode ter no máximo ${ANSWER_TEXT_MAX} caracteres.`,
		);
	}
}
