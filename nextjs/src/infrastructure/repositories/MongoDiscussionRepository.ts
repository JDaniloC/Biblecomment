import {
	IDiscussionRepository,
	DiscussionSort,
} from "@/domain/repositories/IDiscussionRepository";
import { Discussion } from "@/domain/entities/Discussion";
import {
	DiscussionModel,
	IDiscussionDocument,
} from "@/infrastructure/database/models/DiscussionModel";
import { connectToDatabase } from "@/infrastructure/database/connection";
import {
	insertManyIgnoringDuplicates,
	isObjectIdHex,
} from "@/infrastructure/database/insert-many";
import { escapeRegExp } from "@/lib/escape-regexp";
import mongoose from "mongoose";
import { maskHiddenComments } from "./mask-hidden-comments";

/** Translate a `DiscussionSort` into a Mongo sort spec (createdAt tiebreaker). */
function sortSpec(sort: DiscussionSort): Record<string, 1 | -1> {
	if (sort === "active") return { answersCount: -1, createdAt: -1 };
	if (sort === "liked") return { likeCount: -1, createdAt: -1 };
	return { createdAt: -1 };
}

function toEntity(doc: IDiscussionDocument): Discussion {
	return {
		_id: doc._id?.toString(),
		bookAbbrev: doc.bookAbbrev,
		commentId: doc.commentId?.toString(),
		username: doc.username,
		verseReference: doc.verseReference,
		verseText: doc.verseText,
		commentText: doc.commentText,
		quoteStart: doc.quoteStart,
		quoteEnd: doc.quoteEnd,
		commentRemovedWhileHidden: doc.commentRemovedWhileHidden,
		title: doc.title ?? "",
		question: doc.question,
		answersCount: doc.answersCount,
		likeCount: doc.likeCount,
		createdAt: doc.createdAt,
		updatedAt: doc.updatedAt,
	};
}

/** What a read hands out to be shown; see maskHiddenComments. */
function toShown(docs: IDiscussionDocument[]): Promise<Discussion[]> {
	return maskHiddenComments(docs.map(toEntity));
}

async function toShownOne(
	doc: IDiscussionDocument | null,
): Promise<Discussion | null> {
	return doc ? (await toShown([doc]))[0] : null;
}

export class MongoDiscussionRepository implements IDiscussionRepository {
	// skipcq: JS-0105
	async findByBookAbbrev(
		bookAbbrev: string,
		sort: DiscussionSort = "recent",
	): Promise<Discussion[]> {
		await connectToDatabase();
		const docs = await DiscussionModel.find({ bookAbbrev }).sort(
			sortSpec(sort),
		);
		return toShown(docs);
	}

	// skipcq: JS-0105
	async findByBookAbbrevPaginated(
		bookAbbrev: string,
		page: number,
		pageSize: number,
		sort: DiscussionSort = "recent",
	): Promise<Discussion[]> {
		await connectToDatabase();
		const safePage = Math.max(1, page);
		const safeSize = Math.max(1, Math.min(pageSize, 100));
		const docs = await DiscussionModel.find({ bookAbbrev })
			.sort(sortSpec(sort))
			.skip((safePage - 1) * safeSize)
			.limit(safeSize);
		return toShown(docs);
	}

	/**
	 * Sitemap <lastmod> for /comentario/{slug}, whose dynamic content is the
	 * book's most active discussions: ISO date of the newest discussion write
	 * per book, keyed by abbrev; books without discussions are absent.
	 * answersCount/likeCount move via $inc updates, which bump updatedAt.
	 * Sitemap-only, so it lives here rather than on IDiscussionRepository.
	 */
	// skipcq: JS-0105
	async lastModifiedByBook(): Promise<Record<string, string>> {
		await connectToDatabase();
		const rows = await DiscussionModel.aggregate<{
			_id: string;
			last: Date | null;
		}>([
			{
				$group: {
					_id: "$bookAbbrev",
					last: { $max: { $ifNull: ["$updatedAt", "$createdAt"] } },
				},
			},
		]);
		const byBook: Record<string, string> = {};
		for (const row of rows) {
			if (row.last instanceof Date) byBook[row._id] = row.last.toISOString();
		}
		return byBook;
	}

	// skipcq: JS-0105
	async findById(id: string): Promise<Discussion | null> {
		await connectToDatabase();
		if (!mongoose.Types.ObjectId.isValid(id)) return null;
		return toShownOne(await DiscussionModel.findById(id));
	}

	// skipcq: JS-0105
	async findManyByIds(ids: string[]): Promise<Discussion[]> {
		if (ids.length === 0) return [];
		await connectToDatabase();
		const oids = ids
			.filter((id) => mongoose.Types.ObjectId.isValid(id))
			.map((id) => new mongoose.Types.ObjectId(id));
		if (oids.length === 0) return [];
		const docs = await DiscussionModel.find({ _id: { $in: oids } });
		return toShown(docs);
	}

	// skipcq: JS-0105
	async findAllPaginated(
		page: number,
		pageSize: number,
		sort: DiscussionSort = "recent",
		filters?: { q?: string; bookAbbrev?: string },
	): Promise<Discussion[]> {
		await connectToDatabase();
		const safePage = Math.max(1, page);
		const safeSize = Math.max(1, Math.min(pageSize, 100));

		const query: Record<string, unknown> = {};
		const book = filters?.bookAbbrev?.trim();
		if (book) query.bookAbbrev = book;
		const q = filters?.q?.trim();
		if (q) {
			const rx = new RegExp(escapeRegExp(q), "i");
			query.$or = [{ title: rx }, { question: rx }];
		}

		const docs = await DiscussionModel.find(query)
			.sort(sortSpec(sort))
			.skip((safePage - 1) * safeSize)
			.limit(safeSize);
		return toShown(docs);
	}

	// skipcq: JS-0105
	async create(
		discussion: Omit<
			Discussion,
			"_id" | "createdAt" | "updatedAt" | "answers" | "answersCount"
		>,
	): Promise<Discussion> {
		await connectToDatabase();
		const doc = await DiscussionModel.create(discussion);
		return toEntity(doc);
	}

	// skipcq: JS-0105
	async createMany(
		discussions: (Omit<
			Discussion,
			"_id" | "createdAt" | "updatedAt" | "answers" | "answersCount"
		> & { _id?: string; createdAt?: Date })[],
	): Promise<number> {
		if (discussions.length === 0) return 0;
		await connectToDatabase();
		const docs = discussions.map(({ _id, ...d }) =>
			isObjectIdHex(_id) ? { ...d, _id: new mongoose.Types.ObjectId(_id) } : d,
		);
		return insertManyIgnoringDuplicates(DiscussionModel, docs);
	}

	// skipcq: JS-0105
	async update(
		id: string,
		patch: { title: string; question: string },
	): Promise<Discussion | null> {
		await connectToDatabase();
		if (!mongoose.Types.ObjectId.isValid(id)) return null;
		const doc = await DiscussionModel.findByIdAndUpdate(
			id,
			{ $set: { title: patch.title, question: patch.question } },
			{ returnDocument: "after" },
		);
		return toShownOne(doc);
	}

	// skipcq: JS-0105
	async delete(id: string): Promise<void> {
		await connectToDatabase();
		await DiscussionModel.findByIdAndDelete(id);
	}

	/** The stored data, unmasked: for the moderator backup and for totals. */
	// skipcq: JS-0105
	async findAll(): Promise<Discussion[]> {
		await connectToDatabase();
		const docs = await DiscussionModel.find({});
		return docs.map(toEntity);
	}

	// skipcq: JS-0105
	async anonymizeByUsername(
		oldUsername: string,
		replacement: string,
	): Promise<number> {
		await connectToDatabase();
		// Answers are anonymized separately via DiscussionAnswerRepository
		// (Phase 9.3). This method only handles the top-level discussion author.
		const result = await DiscussionModel.updateMany(
			{ username: oldUsername },
			{ $set: { username: replacement } },
		);
		return result.modifiedCount ?? 0;
	}

	// skipcq: JS-0105
	async userHasOpenedDiscussion(username: string): Promise<boolean> {
		await connectToDatabase();
		const doc = await DiscussionModel.findOne({ username }, { _id: 1 });
		return doc !== null;
	}

	// skipcq: JS-0105
	async countByCommentId(commentIds: string[]): Promise<Map<string, number>> {
		const out = new Map<string, number>();
		if (commentIds.length === 0) return out;
		await connectToDatabase();
		const oids = commentIds
			.filter((id) => mongoose.Types.ObjectId.isValid(id))
			.map((id) => new mongoose.Types.ObjectId(id));
		if (oids.length === 0) return out;
		const rows = await DiscussionModel.aggregate<{
			_id: mongoose.Types.ObjectId;
			total: number;
		}>([
			{ $match: { commentId: { $in: oids } } },
			{ $group: { _id: "$commentId", total: { $sum: 1 } } },
		]);
		for (const row of rows) out.set(row._id.toString(), row.total);
		return out;
	}

	// skipcq: JS-0105
	async findByCommentId(commentId: string): Promise<Discussion[]> {
		await connectToDatabase();
		if (!mongoose.Types.ObjectId.isValid(commentId)) return [];
		const docs = await DiscussionModel.find({
			commentId: new mongoose.Types.ObjectId(commentId),
		}).sort({ createdAt: -1 });
		return toShown(docs);
	}

	// skipcq: JS-0105
	async incrementAnswersCount(id: string, delta: number): Promise<void> {
		await connectToDatabase();
		if (!mongoose.Types.ObjectId.isValid(id)) return;
		await DiscussionModel.updateOne(
			{ _id: id },
			{ $inc: { answersCount: delta } },
		);
	}

	// skipcq: JS-0105
	async incrementLikeCount(id: string, delta: number): Promise<void> {
		await connectToDatabase();
		if (!mongoose.Types.ObjectId.isValid(id)) return;
		await DiscussionModel.updateOne(
			{ _id: id },
			{ $inc: { likeCount: delta } },
		);
	}

	// skipcq: JS-0105
	async setLikeCounts(counts: Map<string, number>): Promise<void> {
		const ops = [...counts]
			.filter(([id]) => mongoose.Types.ObjectId.isValid(id))
			.map(([id, likeCount]) => ({
				updateOne: {
					// Skip rows already right, so updatedAt (the hub's sitemap
					// lastmod) only moves when the rendered count changes.
					filter: {
						_id: new mongoose.Types.ObjectId(id),
						likeCount: { $ne: likeCount },
					},
					update: { $set: { likeCount } },
				},
			}));
		if (ops.length === 0) return;
		await connectToDatabase();
		await DiscussionModel.bulkWrite(ops);
	}
}
