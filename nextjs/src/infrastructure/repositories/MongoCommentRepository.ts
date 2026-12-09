import {
	ICommentRepository,
	CommunityFilter,
} from "@/domain/repositories/ICommentRepository";
import { Comment } from "@/domain/entities/Comment";
import type { ReviewCursor, ReviewPage } from "@/domain/entities/CommentReview";
import {
	CommentModel,
	ICommentDocument,
} from "@/infrastructure/database/models/CommentModel";
import { UserModel } from "@/infrastructure/database/models/UserModel";
import { VerifiedTextModel } from "@/infrastructure/database/models/VerifiedTextModel";
import { VerseModel } from "@/infrastructure/database/models/VerseModel";
import { connectToDatabase } from "@/infrastructure/database/connection";
import {
	insertManyIgnoringDuplicates,
	isObjectIdHex,
} from "@/infrastructure/database/insert-many";
import mongoose from "mongoose";
import { keepMaskedAfterRemoval } from "./mask-hidden-comments";

function toEntity(doc: ICommentDocument): Comment {
	return {
		_id: doc._id?.toString(),
		verseId: doc.verseId?.toString() ?? "",
		username: doc.username,
		onTitle: doc.onTitle,
		bookReference: doc.bookReference,
		text: doc.text,
		tags: doc.tags,
		communitySlug: doc.communitySlug,
		verified: doc.verified ?? false,
		verifiedBy: doc.verifiedBy,
		verifiedAt: doc.verifiedAt,
		hiddenAt: doc.hiddenAt,
		hiddenBy: doc.hiddenBy,
		hiddenReason: doc.hiddenReason,
		createdAt: doc.createdAt,
		updatedAt: doc.updatedAt,
	};
}

/**
 * Query fragment matching only visible (not soft-hidden) comments. MongoDB's
 * `{ field: null }` matches both an explicit null AND a missing field, so
 * this also covers legacy docs that predate `hiddenAt`. Spread into a filter
 * as a sibling key — never inside an existing `$or`, or hidden comments leak
 * when a filter is active.
 */
const NOT_HIDDEN = { hiddenAt: null } as const;

/**
 * Batch-enriches a list of Comment entities with each author's email-
 * verification state. Issues a SINGLE UserModel query for all distinct
 * usernames — never N+1. Assigns `authorEmailVerified` on each comment.
 * Not exported; internal to this module.
 */
async function attachAuthorVerification(
	comments: Comment[],
): Promise<Comment[]> {
	if (comments.length === 0) return comments;
	const usernames = Array.from(
		new Set(comments.map((c) => c.username).filter(Boolean)),
	);
	if (usernames.length === 0) return comments;
	const docs = await UserModel.find(
		{ username: { $in: usernames } },
		{ username: 1, emailVerifiedAt: 1 },
	);
	const verifiedMap = new Map<string, boolean>(
		docs.map((d) => [d.username as string, Boolean(d.emailVerifiedAt)]),
	);
	return comments.map((c) => ({
		...c,
		authorEmailVerified: verifiedMap.get(c.username) ?? false,
	}));
}

/** With `keptBy`, a text kept after that instant stays. */
async function eraseVerifiedTexts(
	commentIds: (string | mongoose.Types.ObjectId)[],
	keptBy?: Date,
): Promise<number> {
	const result = await VerifiedTextModel.deleteMany({
		commentId: { $in: commentIds },
		...(keptBy ? { editedAt: { $lte: keptBy } } : {}),
	});
	return result.deletedCount ?? 0;
}

/**
 * Whether the name on a comment belongs to an account that is not being deleted.
 * `renameFrom`: an unfinished rename leaves comments under the old name.
 */
async function hasLiveAccount(username: string): Promise<boolean> {
	const account = await UserModel.exists({
		$or: [{ username }, { renameFrom: username }],
		deletion: null,
	});
	return account !== null;
}

export class MongoCommentRepository implements ICommentRepository {
	// skipcq: JS-0105
	async findByVerseId(verseId: string): Promise<Comment[]> {
		await connectToDatabase();
		if (!mongoose.Types.ObjectId.isValid(verseId)) return [];
		const docs = await CommentModel.find({
			verseId: new mongoose.Types.ObjectId(verseId),
			...NOT_HIDDEN,
		}).sort({ createdAt: -1 });
		return attachAuthorVerification(docs.map(toEntity));
	}

	// skipcq: JS-0105
	async findByVerseIdFiltered(
		verseId: string,
		communities: CommunityFilter,
	): Promise<Comment[]> {
		await connectToDatabase();
		if (!mongoose.Types.ObjectId.isValid(verseId)) return [];
		const filter: Record<string, unknown> = {
			verseId: new mongoose.Types.ObjectId(verseId),
			// Sibling key — ANDed with the community $or below, never inside it.
			...NOT_HIDDEN,
		};
		if (communities === null) {
			// Strictly "general feed" — exclude any comment with a community tag.
			filter.communitySlug = { $in: [null, undefined] };
		} else if (Array.isArray(communities)) {
			// Always include the general feed alongside the chosen communities so
			// toggling "show community X" doesn't visually erase the unmarked posts.
			filter.$or = [
				{ communitySlug: { $in: [null, undefined] } },
				{ communitySlug: { $in: communities } },
			];
		}
		// `undefined` falls through with no filter — equivalent to findByVerseId.
		const docs = await CommentModel.find(filter).sort({ createdAt: -1 });
		return attachAuthorVerification(docs.map(toEntity));
	}

	// skipcq: JS-0105
	async findByCommunity(
		slug: string,
		page: number,
		pageSize: number,
	): Promise<{ items: Comment[]; total: number }> {
		await connectToDatabase();
		const safePage = Math.max(1, page);
		const safeSize = Math.max(1, Math.min(pageSize, 200));
		const filter = { communitySlug: slug };
		const [docs, total] = await Promise.all([
			CommentModel.find(filter)
				.sort({ createdAt: -1, _id: -1 })
				.skip((safePage - 1) * safeSize)
				.limit(safeSize),
			CommentModel.countDocuments(filter),
		]);
		return { items: await attachAuthorVerification(docs.map(toEntity)), total };
	}

	// skipcq: JS-0105
	async findByUsernamesPaginated(
		usernames: string[],
		page: number,
		pageSize: number,
		opts?: { q?: string },
	): Promise<{ items: Comment[]; total: number }> {
		if (usernames.length === 0) return { items: [], total: 0 };
		await connectToDatabase();
		const safePage = Math.max(1, page);
		const safeSize = Math.max(1, Math.min(pageSize, 200));
		const filter: Record<string, unknown> = {
			username: { $in: usernames },
			// Sibling key — ANDed with the search $or below, never inside it.
			...NOT_HIDDEN,
		};
		const term = opts?.q?.trim();
		if (term) {
			// Case-insensitive substring on text/bookReference — simple regex
			// rather than $text so short queries (1-2 chars) still match. The
			// username predicate already narrows the candidate set drastically
			// (community members only), so the regex cost is bounded.
			const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			const re = new RegExp(escaped, "i");
			filter.$or = [{ text: re }, { bookReference: re }];
		}
		const [docs, total] = await Promise.all([
			CommentModel.find(filter)
				.sort({ createdAt: -1, _id: -1 })
				.skip((safePage - 1) * safeSize)
				.limit(safeSize),
			CommentModel.countDocuments(filter),
		]);
		return { items: await attachAuthorVerification(docs.map(toEntity)), total };
	}

	// skipcq: JS-0105
	async lastCreatedAtByUsernames(
		usernames: string[],
	): Promise<Record<string, string>> {
		if (usernames.length === 0) return {};
		await connectToDatabase();
		const rows = await CommentModel.aggregate<{
			_id: string;
			last: Date | null;
		}>([
			{ $match: { username: { $in: usernames }, ...NOT_HIDDEN } },
			{ $group: { _id: "$username", last: { $max: "$createdAt" } } },
		]);
		const byUsername: Record<string, string> = {};
		for (const row of rows) {
			if (row.last instanceof Date) {
				byUsername[row._id] = row.last.toISOString();
			}
		}
		return byUsername;
	}

	// skipcq: JS-0105
	async findByUsername(username: string): Promise<Comment[]> {
		await connectToDatabase();
		const docs = await CommentModel.find({ username }).sort({ createdAt: -1 });
		return attachAuthorVerification(docs.map(toEntity));
	}

	// skipcq: JS-0105
	async findCommentTimestampsByUsername(username: string): Promise<Date[]> {
		await connectToDatabase();
		const docs = await CommentModel.find(
			{ username },
			{ createdAt: 1, _id: 0 },
		);
		return docs.map((d) => d.createdAt).filter((d): d is Date => d != null);
	}

	// skipcq: JS-0105
	async findByUsernamePaginated(
		username: string,
		page: number,
		pageSize: number,
		opts?: { includeHidden?: boolean },
	): Promise<Comment[]> {
		await connectToDatabase();
		const safePage = Math.max(1, page);
		const safeSize = Math.max(1, Math.min(pageSize, 200));
		// Public profile views exclude hidden comments; the author's own
		// "Meus Comentários" tab passes includeHidden so they still see them.
		const filter: Record<string, unknown> = { username };
		if (!opts?.includeHidden) Object.assign(filter, NOT_HIDDEN);
		const docs = await CommentModel.find(filter)
			.sort({ createdAt: -1 })
			.skip((safePage - 1) * safeSize)
			.limit(safeSize);
		return attachAuthorVerification(docs.map(toEntity));
	}

	// skipcq: JS-0105
	async findById(id: string): Promise<Comment | null> {
		await connectToDatabase();
		if (!mongoose.Types.ObjectId.isValid(id)) return null;
		const doc = await CommentModel.findById(id);
		if (!doc) return null;
		const [enriched] = await attachAuthorVerification([toEntity(doc)]);
		return enriched ?? null;
	}

	// skipcq: JS-0105
	async findAllPaginated(page: number, pageSize: number): Promise<Comment[]> {
		await connectToDatabase();
		const docs = await CommentModel.find(NOT_HIDDEN)
			.sort({ createdAt: -1 })
			.skip((page - 1) * pageSize)
			.limit(pageSize);
		return attachAuthorVerification(docs.map(toEntity));
	}

	// skipcq: JS-0105
	async findManyByIds(ids: string[]): Promise<Comment[]> {
		if (ids.length === 0) return [];
		await connectToDatabase();
		const oids = ids
			.filter((id) => mongoose.Types.ObjectId.isValid(id))
			.map((id) => new mongoose.Types.ObjectId(id));
		if (oids.length === 0) return [];
		const docs = await CommentModel.find({ _id: { $in: oids } });
		return attachAuthorVerification(docs.map(toEntity));
	}

	// skipcq: JS-0105
	async create(
		comment: Omit<Comment, "_id" | "createdAt" | "updatedAt">,
	): Promise<Comment> {
		await connectToDatabase();
		const doc = await CommentModel.create({
			...comment,
			verseId: new mongoose.Types.ObjectId(comment.verseId),
		});
		return toEntity(doc);
	}

	// skipcq: JS-0105
	async createMany(
		comments: (Omit<Comment, "_id" | "createdAt" | "updatedAt"> & {
			_id?: string;
			createdAt?: Date;
		})[],
	): Promise<number> {
		if (comments.length === 0) return 0;
		await connectToDatabase();
		const docs = comments
			.filter((c) => mongoose.Types.ObjectId.isValid(c.verseId))
			.map(({ _id, ...c }) => ({
				...c,
				// Keeping the original id makes a re-run skip the row (duplicate
				// key) and keeps discussion.commentId links pointing at it.
				...(isObjectIdHex(_id)
					? { _id: new mongoose.Types.ObjectId(_id) }
					: {}),
				verseId: new mongoose.Types.ObjectId(c.verseId),
			}));
		return insertManyIgnoringDuplicates(CommentModel, docs);
	}

	// skipcq: JS-0105
	async update(
		id: string,
		data: Partial<Comment>,
		opts?: { dropVerification?: boolean },
	): Promise<Comment | null> {
		await connectToDatabase();
		if (!mongoose.Types.ObjectId.isValid(id)) return null;
		if (!opts?.dropVerification) {
			const doc = await CommentModel.findByIdAndUpdate(
				id,
				{ $set: data },
				{ returnDocument: "after" },
			);
			return doc ? toEntity(doc) : null;
		}

		// One write, so the new data is never stored beside the old seal. It
		// hands back what it replaced: the sealed text, if there was a seal.
		const before = await CommentModel.findByIdAndUpdate(
			id,
			{
				$set: { ...data, verified: false },
				$unset: { verifiedBy: "", verifiedAt: "" },
			},
			{ returnDocument: "before" },
		);
		if (!before) return null;
		// A later edit finds no seal, so the first verified text stays.
		if (before.verified) {
			await VerifiedTextModel.updateOne(
				{ commentId: before._id },
				{ $set: { text: before.text, editedAt: new Date() } },
				{ upsert: true },
			);
		}
		const doc = await CommentModel.findById(id);
		// Deleted or verified again while this was being saved, or the account
		// is going away: nothing to keep. Checked after writing, so a deletion
		// that is not seen here has yet to erase the author's texts.
		if (!doc || doc.verified || !(await hasLiveAccount(doc.username))) {
			await eraseVerifiedTexts([id]);
		}
		return doc ? toEntity(doc) : null;
	}

	// skipcq: JS-0105
	async delete(id: string): Promise<void> {
		await connectToDatabase();
		// First, so the discussions are masked before the comment is gone.
		await keepMaskedAfterRemoval(id);
		// Before, so a failure can't leave a text with no comment; and after,
		// for an edit that was being saved meanwhile.
		await eraseVerifiedTexts([id]);
		await CommentModel.findByIdAndDelete(id);
		await eraseVerifiedTexts([id]);
	}

	// skipcq: JS-0105 - required by ICommentRepository
	async forgetVerifiedTexts(username: string): Promise<number> {
		await connectToDatabase();
		const ids = await CommentModel.distinct("_id", { username });
		return eraseVerifiedTexts(ids as mongoose.Types.ObjectId[]);
	}

	// skipcq: JS-0105 - required by ICommentRepository
	async findForReview(opts: {
		limit: number;
		cursor?: ReviewCursor | null;
	}): Promise<ReviewPage> {
		await connectToDatabase();
		const limit = Math.max(1, Math.min(opts.limit, 100));
		const group = opts.cursor?.group ?? "edited";
		const after = opts.cursor?.after;
		const waiting = { verified: { $ne: true }, ...NOT_HIDDEN };

		// Few rows: one per comment edited after being verified, until reviewed.
		const kept = await VerifiedTextModel.find(
			{},
			{ commentId: 1, editedAt: 1, _id: 0 },
		)
			.sort({ editedAt: -1, commentId: -1 })
			.lean();
		const keptIds = kept.map((k) => k.commentId);
		const [keptDocs, total] = await Promise.all([
			CommentModel.find({ _id: { $in: keptIds } }),
			CommentModel.countDocuments(waiting),
		]);
		const keptById = new Map(keptDocs.map((d) => [String(d._id), d]));
		// A verified or deleted comment has nothing left to compare: its erasure
		// failed. Matched by `editedAt`, so that a text kept meanwhile stays.
		const leftovers = kept.filter((k) => {
			const doc = keptById.get(String(k.commentId));
			return !doc || doc.verified;
		});
		if (leftovers.length > 0) {
			await VerifiedTextModel.deleteMany({
				$or: leftovers.map(({ commentId, editedAt }) => ({
					commentId,
					editedAt,
				})),
			});
		}
		// Latest edit first, without the hidden ones.
		const edited = kept.flatMap((k) => {
			const id = String(k.commentId);
			const doc = keptById.get(id);
			return doc && !doc.verified && !doc.hiddenAt
				? [{ id, at: k.editedAt, doc }]
				: [];
		});

		let nextCursor: ReviewCursor | null = null;
		let editedPage: typeof edited = [];
		if (group === "edited") {
			const rest = after
				? edited.filter(
						(k) =>
							k.at < after.at ||
							(k.at.getTime() === after.at.getTime() && k.id < after.id),
					)
				: edited;
			editedPage = rest.slice(0, limit);
			const last = editedPage[editedPage.length - 1];
			if (rest.length > limit && last) {
				nextCursor = { group, after: { at: last.at, id: last.id } };
			}
		}

		let unsealed: ICommentDocument[] = [];
		if (!nextCursor) {
			const room = limit - editedPage.length;
			const filter: Record<string, unknown> = {
				...waiting,
				_id: { $nin: keptIds },
			};
			if (group === "unsealed" && after) {
				filter.$or = [
					{ createdAt: { $lt: after.at } },
					{ createdAt: after.at, _id: { $lt: after.id } },
				];
			}
			const docs = await CommentModel.find(filter)
				.sort({ createdAt: -1, _id: -1 })
				.limit(room + 1);
			unsealed = docs.slice(0, room);
			if (docs.length > room) {
				const last = unsealed[unsealed.length - 1];
				if (room === 0) {
					nextCursor = { group: "unsealed" };
				} else if (last?.createdAt) {
					nextCursor = {
						group: "unsealed",
						after: { at: last.createdAt, id: String(last._id) },
					};
				}
			}
		}

		const texts = await VerifiedTextModel.find(
			{ commentId: { $in: editedPage.map((k) => k.id) } },
			{ commentId: 1, text: 1, _id: 0 },
		).lean();
		const textById = new Map(texts.map((t) => [String(t.commentId), t.text]));

		return {
			items: [
				...editedPage.map((k) => ({
					comment: toEntity(k.doc),
					textWhenVerified: textById.get(k.id),
					editedAt: k.at,
				})),
				...unsealed.map((d) => ({ comment: toEntity(d) })),
			],
			nextCursor,
			total,
			editedTotal: edited.length,
		};
	}

	// skipcq: JS-0105
	async findAll(): Promise<Comment[]> {
		await connectToDatabase();
		const docs = await CommentModel.find({});
		return attachAuthorVerification(docs.map(toEntity));
	}

	// skipcq: JS-0105
	async searchByText(query: string): Promise<Comment[]> {
		await connectToDatabase();
		const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		// select() instead of find()'s projection argument, which Mongoose types
		// as a partial document that toEntity does not accept.
		const docs = await CommentModel.find({
			text: { $regex: escaped, $options: "i" },
			...NOT_HIDDEN,
		})
			.select({
				_id: 1,
				text: 1,
				username: 1,
				bookReference: 1,
				createdAt: 1,
				verseId: 1,
			})
			.sort({ createdAt: -1 })
			.limit(100);
		return attachAuthorVerification(docs.map(toEntity));
	}

	// skipcq: JS-0105
	async anonymizeByUsername(
		oldUsername: string,
		replacement: string,
	): Promise<number> {
		await connectToDatabase();
		const result = await CommentModel.updateMany(
			{ username: oldUsername },
			{ $set: { username: replacement } },
		);
		return result.modifiedCount ?? 0;
	}

	// skipcq: JS-0105
	async replaceModeratorRefs(from: string, to: string): Promise<number> {
		await connectToDatabase();
		const [verified, hidden] = await Promise.all([
			CommentModel.updateMany(
				{ verifiedBy: from },
				{ $set: { verifiedBy: to } },
			),
			CommentModel.updateMany({ hiddenBy: from }, { $set: { hiddenBy: to } }),
		]);
		return (verified.modifiedCount ?? 0) + (hidden.modifiedCount ?? 0);
	}

	// skipcq: JS-0105
	async findForModeration(opts: {
		q?: string;
		cursor?: { createdAt: Date; id: string } | null;
		limit: number;
		usernamesIn?: string[];
		includeHidden?: boolean;
	}): Promise<{
		items: Comment[];
		nextCursor: { createdAt: Date; id: string } | null;
	}> {
		await connectToDatabase();
		const limit = Math.max(1, Math.min(opts.limit, 100));
		const term = opts.q?.trim();
		// Empty `usernamesIn` is explicit "nobody to show" — short-circuit so we
		// don't issue a query with `{ username: { $in: [] } }` which always
		// matches zero rows but still hits the DB.
		if (opts.usernamesIn && opts.usernamesIn.length === 0) {
			return { items: [], nextCursor: null };
		}
		const usernamesPred = opts.usernamesIn
			? { username: { $in: opts.usernamesIn } }
			: null;

		// Cursor predicate: strict-less-than on (createdAt, _id) using the
		// compound index { createdAt: -1, _id: -1 }. Splitting into the two
		// OR branches keeps the query sargable.
		const cursorPred = opts.cursor
			? {
					$or: [
						{ createdAt: { $lt: opts.cursor.createdAt } },
						mongoose.Types.ObjectId.isValid(opts.cursor.id)
							? {
									createdAt: opts.cursor.createdAt,
									_id: { $lt: new mongoose.Types.ObjectId(opts.cursor.id) },
								}
							: { _id: null },
					],
				}
			: null;

		// Public feeds (recent / following) share this method and must not
		// leak hidden comments; the moderation panel passes includeHidden.
		const hiddenPred = opts.includeHidden ? null : NOT_HIDDEN;

		let docs: ICommentDocument[];
		if (!term) {
			const filter: Record<string, unknown> = { ...(cursorPred ?? {}) };
			if (usernamesPred) Object.assign(filter, usernamesPred);
			if (hiddenPred) Object.assign(filter, hiddenPred);
			docs = await CommentModel.find(filter)
				.sort({ createdAt: -1, _id: -1 })
				.limit(limit + 1);
		} else {
			// $text doesn't compose inside $or, so we issue both sides in
			// parallel and merge in JS. Each side is bounded by `limit + 1`,
			// so the merge buffer is at most 2*(limit+1) — tiny.
			const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			const re = new RegExp(escaped, "i");

			const textFilter: Record<string, unknown> = { $text: { $search: term } };
			const metaFilter: Record<string, unknown> = {
				$or: [{ username: re }, { bookReference: re }],
			};
			if (cursorPred) {
				textFilter.$and = [cursorPred];
				metaFilter.$and = [cursorPred];
			}
			if (usernamesPred) {
				Object.assign(textFilter, usernamesPred);
				Object.assign(metaFilter, usernamesPred);
			}
			if (hiddenPred) {
				// Sibling key — ANDed with metaFilter's $or, never inside it.
				Object.assign(textFilter, hiddenPred);
				Object.assign(metaFilter, hiddenPred);
			}

			const [byText, byMeta] = await Promise.all([
				CommentModel.find(textFilter)
					.sort({ createdAt: -1, _id: -1 })
					.limit(limit + 1),
				CommentModel.find(metaFilter)
					.sort({ createdAt: -1, _id: -1 })
					.limit(limit + 1),
			]);

			const seen = new Set<string>();
			docs = [...byText, ...byMeta]
				.filter((d) => {
					const id = d._id?.toString() ?? "";
					if (seen.has(id)) return false;
					seen.add(id);
					return true;
				})
				.sort((a, b) => {
					const ad = a.createdAt?.getTime() ?? 0;
					const bd = b.createdAt?.getTime() ?? 0;
					if (ad !== bd) return bd - ad;
					return (b._id?.toString() ?? "").localeCompare(
						a._id?.toString() ?? "",
					);
				})
				.slice(0, limit + 1);
		}

		const hasMore = docs.length > limit;
		const items = await attachAuthorVerification(
			(hasMore ? docs.slice(0, limit) : docs).map(toEntity),
		);
		const last = items[items.length - 1];
		const nextCursor =
			hasMore && last?.createdAt && last._id
				? { createdAt: last.createdAt, id: last._id }
				: null;

		return { items, nextCursor };
	}

	// skipcq: JS-0105
	async setVerified(
		id: string,
		verified: boolean,
		by: string | null,
		onlyIfText?: string,
	): Promise<Comment | null> {
		await connectToDatabase();
		if (!mongoose.Types.ObjectId.isValid(id)) return null;
		const now = new Date();
		const update = verified
			? {
					$set: {
						verified: true,
						verifiedBy: by ?? "",
						verifiedAt: now,
					},
				}
			: {
					$set: { verified: false },
					$unset: { verifiedBy: "", verifiedAt: "" },
				};
		const doc = await CommentModel.findOneAndUpdate(
			{ _id: id, ...(onlyIfText === undefined ? {} : { text: onlyIfText }) },
			update,
			{ returnDocument: "after" },
		);
		// The moderator has read the new text: nothing left to compare it with.
		// An edit made since keeps what was just verified.
		if (doc && verified) await eraseVerifiedTexts([id], now);
		return doc ? toEntity(doc) : null;
	}

	// skipcq: JS-0105
	async setHidden(
		id: string,
		hidden: boolean,
		by: string | null,
		reason: "moderator" | "account-disabled" | null,
	): Promise<Comment | null> {
		await connectToDatabase();
		if (!mongoose.Types.ObjectId.isValid(id)) return null;
		const update = hidden
			? {
					$set: {
						hiddenAt: new Date(),
						hiddenBy: by ?? "",
						hiddenReason: reason ?? "moderator",
					},
				}
			: { $unset: { hiddenAt: "", hiddenBy: "", hiddenReason: "" } };
		const doc = await CommentModel.findByIdAndUpdate(id, update, {
			returnDocument: "after",
		});
		return doc ? toEntity(doc) : null;
	}

	// skipcq: JS-0105
	async hideAllByUsername(username: string, by: string): Promise<number> {
		await connectToDatabase();
		// The `hiddenAt` guard skips comments already hidden — an individually
		// moderator-hidden comment keeps its "moderator" reason and so survives
		// a later re-enable (unhideAllByUsernameCascade only touches the
		// "account-disabled" ones).
		const result = await CommentModel.updateMany(
			{ username, ...NOT_HIDDEN },
			{
				$set: {
					hiddenAt: new Date(),
					hiddenBy: by,
					hiddenReason: "account-disabled",
				},
			},
		);
		return result.modifiedCount ?? 0;
	}

	// skipcq: JS-0105
	async unhideAllByUsernameCascade(username: string): Promise<number> {
		await connectToDatabase();
		const result = await CommentModel.updateMany(
			{ username, hiddenReason: "account-disabled" },
			{ $unset: { hiddenAt: "", hiddenBy: "", hiddenReason: "" } },
		);
		return result.modifiedCount ?? 0;
	}

	// skipcq: JS-0105
	async countsForChapter(
		verseIds: string[],
	): Promise<{ countMap: Record<string, number>; titleCount: number }> {
		if (verseIds.length === 0) return { countMap: {}, titleCount: 0 };
		await connectToDatabase();
		const oids = verseIds
			.filter((id) => mongoose.Types.ObjectId.isValid(id))
			.map((id) => new mongoose.Types.ObjectId(id));
		if (oids.length === 0) return { countMap: {}, titleCount: 0 };

		const rows = await CommentModel.aggregate<{
			_id: { verseId: mongoose.Types.ObjectId; onTitle: boolean };
			count: number;
		}>([
			{ $match: { verseId: { $in: oids }, ...NOT_HIDDEN } },
			{
				$group: {
					_id: {
						verseId: "$verseId",
						onTitle: { $ifNull: ["$onTitle", false] },
					},
					count: { $sum: 1 },
				},
			},
		]);

		let titleCount = 0;
		const countMap: Record<string, number> = {};
		for (const row of rows) {
			if (row._id.onTitle) titleCount += row.count;
			else
				countMap[row._id.verseId.toString()] =
					(countMap[row._id.verseId.toString()] ?? 0) + row.count;
		}
		return { countMap, titleCount };
	}

	// skipcq: JS-0105
	async findDailyFeatured(dayIndex: number): Promise<Comment | null> {
		await connectToDatabase();
		const filter = {
			onTitle: false,
			...NOT_HIDDEN,
			$expr: { $gte: [{ $strLenCP: "$text" }, 40] },
		};
		const total = await CommentModel.countDocuments(filter);
		if (total === 0) return null;
		const skip = dayIndex % total;
		const doc = await CommentModel.findOne(filter).sort({ _id: 1 }).skip(skip);
		if (!doc) return null;
		const [enriched] = await attachAuthorVerification([toEntity(doc)]);
		return enriched ?? null;
	}

	/**
	 * What the print page may show of these verses, newest first. Besides the
	 * hidden comments it drops every author whose account is disabled, because a
	 * moderator can un-hide one comment of such an account. Print-only, so it
	 * lives here rather than on ICommentRepository.
	 */
	// skipcq: JS-0105
	async findPrintableByVerseIds(verseIds: string[]): Promise<Comment[]> {
		const oids = verseIds
			.filter((id) => mongoose.Types.ObjectId.isValid(id))
			.map((id) => new mongoose.Types.ObjectId(id));
		if (oids.length === 0) return [];
		await connectToDatabase();
		const docs = await CommentModel.find({
			verseId: { $in: oids },
			...NOT_HIDDEN,
		}).sort({ createdAt: -1, _id: -1 });
		const comments = docs.map(toEntity);
		const authors = Array.from(new Set(comments.map((c) => c.username)));
		// renameFrom too: an unfinished rename leaves comments under the old name.
		const disabled = await UserModel.find(
			{
				$or: [{ username: { $in: authors } }, { renameFrom: { $in: authors } }],
				disabledAt: { $ne: null },
			},
			{ username: 1, renameFrom: 1 },
		);
		const blocked = new Set(
			disabled.flatMap((u) => [u.username, u.renameFrom]),
		);
		return comments.filter((c) => !blocked.has(c.username));
	}

	/**
	 * Sitemap <lastmod> for /verses/{abbrev}/{chapter}: ISO date of the newest
	 * comment write per chapter, keyed `${abbrev}/${chapter}`; chapters
	 * without comments are absent. Comments only link to a chapter through
	 * verseId, so group per verse first and resolve each distinct verse once.
	 * No hiddenAt filter on purpose: hiding/unhiding bumps updatedAt and
	 * changes the per-verse counts the page renders. Hard deletes leave no
	 * trace, so a deletion does not advance the date. Sitemap-only, so it
	 * lives here rather than on ICommentRepository.
	 */
	// skipcq: JS-0105
	async lastModifiedByChapter(): Promise<Record<string, string>> {
		await connectToDatabase();
		const rows = await CommentModel.aggregate<{
			_id: { abbrev: string; chapter: number };
			last: Date | null;
		}>([
			{
				$group: {
					_id: "$verseId",
					last: { $max: { $ifNull: ["$updatedAt", "$createdAt"] } },
				},
			},
			{
				$lookup: {
					from: VerseModel.collection.name,
					localField: "_id",
					foreignField: "_id",
					pipeline: [{ $project: { _id: 0, abbrev: 1, chapter: 1 } }],
					as: "verse",
				},
			},
			{ $unwind: "$verse" },
			{
				$group: {
					_id: { abbrev: "$verse.abbrev", chapter: "$verse.chapter" },
					last: { $max: "$last" },
				},
			},
		]);
		const byChapter: Record<string, string> = {};
		for (const row of rows) {
			if (row.last instanceof Date)
				byChapter[`${row._id.abbrev}/${row._id.chapter}`] =
					row.last.toISOString();
		}
		return byChapter;
	}

	/**
	 * ISO date of each author's newest comment write, keyed by username;
	 * authors without comments are absent. Hidden comments count (hiding
	 * bumps updatedAt). Feeds the community pages' sitemap <lastmod>, so it
	 * lives here rather than on ICommentRepository.
	 */
	// skipcq: JS-0105
	async lastModifiedByUsername(
		usernames: string[],
	): Promise<Record<string, string>> {
		if (usernames.length === 0) return {};
		await connectToDatabase();
		const rows = await CommentModel.aggregate<{
			_id: string;
			last: Date | null;
		}>([
			{ $match: { username: { $in: usernames } } },
			{
				$group: {
					_id: "$username",
					last: { $max: { $ifNull: ["$updatedAt", "$createdAt"] } },
				},
			},
		]);
		const byUsername: Record<string, string> = {};
		for (const row of rows) {
			if (row.last instanceof Date)
				byUsername[row._id] = row.last.toISOString();
		}
		return byUsername;
	}
}
