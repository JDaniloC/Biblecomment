import type { Comment } from "@/domain/entities/Comment";
import type { ICitationRepository } from "@/domain/repositories/ICitationRepository";
import type { ICommentRepository } from "@/domain/repositories/ICommentRepository";
import type { IVerseRepository } from "@/domain/repositories/IVerseRepository";
import {
	citationExcerpt,
	citedVerses,
	commentReferences,
	crossingChapters,
	verseKey,
	type VerseCitation,
} from "@/lib/citations";

const writtenAt = ({ createdAt }: Comment) => createdAt?.getTime() ?? 0;

/**
 * The comments of other places that cite a verse, newest first. The index only
 * says which comments to look at: what is shown comes from how each one is now,
 * so hiding, deleting or editing takes effect at once.
 */
export class GetVerseCitationsUseCase {
	constructor(
		private readonly citations: ICitationRepository,
		private readonly comments: Pick<ICommentRepository, "findManyByIds">,
		private readonly verses: Pick<
			IVerseRepository,
			"findByAbbrevChapterVerse" | "findManyByIds"
		>,
	) {}

	async execute(
		abbrev: string,
		chapter: number,
		verse: number,
	): Promise<VerseCitation[]> {
		const key = verseKey(abbrev, chapter, verse);
		const ids = (await this.citations.index())[key];
		// Most verses are cited nowhere: answer without asking the database.
		if (!ids?.length) return [];
		const target = await this.verses.findByAbbrevChapterVerse(
			abbrev,
			chapter,
			verse,
		);
		if (!target) return [];

		// The verse's own comments are already in its list. An overview comment is
		// stored under the chapter's first verse without belonging to it.
		const candidates = (await this.comments.findManyByIds(ids))
			.filter((c) => !c.hiddenAt && (c.onTitle || c.verseId !== target._id))
			.map((comment) => ({
				comment,
				references: commentReferences(comment.text, comment.bookReference),
			}));
		const lastVerses = await this.citations.lastVerses(
			candidates.flatMap(({ references }) => crossingChapters(references)),
		);
		const citing = candidates.flatMap(({ comment, references }) => {
			const reference = citedVerses(references, lastVerses).get(key);
			return reference ? [{ comment, reference }] : [];
		});

		const origins = await this.verses.findManyByIds(
			citing.map(({ comment }) => comment.verseId),
		);
		const originById = new Map(origins.map((origin) => [origin._id, origin]));

		return citing
			.sort((a, b) => writtenAt(b.comment) - writtenAt(a.comment))
			.flatMap(({ comment, reference }) => {
				const origin = originById.get(comment.verseId);
				if (!origin) return [];
				return [
					{
						commentId: comment._id ?? "",
						username: comment.username,
						abbrev: origin.abbrev,
						chapter: origin.chapter,
						...(comment.onTitle ? {} : { verse: origin.verseNumber }),
						excerpt: citationExcerpt(
							comment.text,
							reference.start,
							reference.end,
						),
					},
				];
			});
	}
}
