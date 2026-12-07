import type { ICitationRepository } from "@/domain/repositories/ICitationRepository";
import { CommentModel } from "@/infrastructure/database/models/CommentModel";
import { VerseModel } from "@/infrastructure/database/models/VerseModel";
import { connectToDatabase } from "@/infrastructure/database/connection";
import { conditionalCache } from "@/lib/conditional-cache";
import {
	chapterKey,
	citedVerses,
	commentReferences,
	crossingChapters,
	type ChapterId,
} from "@/lib/citations";

async function lastVersesOf(
	chapters: ChapterId[],
): Promise<Map<string, number>> {
	if (chapters.length === 0) return new Map();
	await connectToDatabase();
	const rows = await VerseModel.aggregate<{ _id: ChapterId; last: number }>([
		{ $match: { $or: chapters } },
		{
			$group: {
				_id: { abbrev: "$abbrev", chapter: "$chapter" },
				last: { $max: "$verseNumber" },
			},
		},
	]);
	return new Map(
		rows.map(({ _id, last }) => [chapterKey(_id.abbrev, _id.chapter), last]),
	);
}

// Reads every visible comment. Only ids are kept: never the text or the author.
async function buildIndex(): Promise<Record<string, string[]>> {
	await connectToDatabase();
	// `hiddenAt: null` also matches the comments that never had the field.
	const docs = await CommentModel.find(
		{ hiddenAt: null },
		{ text: 1, bookReference: 1 },
	).lean();
	const comments = docs.map((doc) => ({
		id: String(doc._id),
		references: commentReferences(doc.text ?? "", doc.bookReference ?? ""),
	}));
	const lastVerses = await lastVersesOf(
		comments.flatMap(({ references }) => crossingChapters(references)),
	);

	const index: Record<string, string[]> = {};
	for (const { id, references } of comments) {
		for (const key of citedVerses(references, lastVerses).keys()) {
			(index[key] ??= []).push(id);
		}
	}
	return index;
}

// The expiry covers every way a comment is written; the actions that create or
// edit one also bust the tag, to skip the wait.
const buildIndexCached = conditionalCache(buildIndex, ["citation-index"], {
	revalidate: 300,
	tags: ["citations"],
});

export class MongoCitationRepository implements ICitationRepository {
	// skipcq: JS-0105
	index(): Promise<Record<string, string[]>> {
		return buildIndexCached();
	}

	// skipcq: JS-0105
	lastVerses(chapters: ChapterId[]): Promise<Map<string, number>> {
		return lastVersesOf(chapters);
	}
}
