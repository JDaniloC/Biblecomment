import mongoose from "mongoose";
import {
	IUserRepository,
	AdminUserCursor,
} from "@/domain/repositories/IUserRepository";
import { User, UserDeletion } from "@/domain/entities/User";
import { PublicUserDTO } from "@/domain/dto/PublicUserDTO";
import { AdminUserDTO } from "@/domain/dto/AdminUserDTO";
import {
	UserModel,
	IUserDocument,
} from "@/infrastructure/database/models/UserModel";
import { connectToDatabase } from "@/infrastructure/database/connection";

function toEntity(doc: IUserDocument): User {
	return {
		_id: doc._id?.toString(),
		email: doc.email,
		username: doc.username,
		displayName: doc.displayName,
		password: doc.password,
		state: doc.state,
		belief: doc.belief,
		showBelief: doc.showBelief ?? false,
		moderator: doc.moderator,
		// Copy MongooseArray → plain Array. Auth.js calls structuredClone on
		// the user object during JWT encode and a MongooseArray (which carries
		// hidden parent refs) blows up DataCloneError.
		tutorialsCompleted: doc.tutorialsCompleted
			? [...doc.tutorialsCompleted]
			: [],
		badges: doc.badges ? [...doc.badges] : [],
		disabledAt: doc.disabledAt,
		disabledBy: doc.disabledBy,
		emailVerifiedAt: doc.emailVerifiedAt,
		pendingEmail: doc.pendingEmail,
		renameFrom: doc.renameFrom,
		deletion: doc.deletion?.requestedAt
			? {
					requestedAt: doc.deletion.requestedAt,
					communityIds: [...(doc.deletion.communityIds ?? [])],
					discussionIds: [...(doc.deletion.discussionIds ?? [])],
				}
			: undefined,
		sessionVersion: doc.sessionVersion ?? 0,
		createdAt: doc.createdAt,
		updatedAt: doc.updatedAt,
	};
}

export class MongoUserRepository implements IUserRepository {
	// skipcq: JS-0105
	async findByEmail(email: string): Promise<User | null> {
		await connectToDatabase();
		const doc = await UserModel.findOne({ email: email.toLowerCase() });
		return doc ? toEntity(doc) : null;
	}

	// skipcq: JS-0105
	async findByUsername(username: string): Promise<User | null> {
		await connectToDatabase();
		// Username is stored case-preserved (legacy accounts use mixed case like
		// "JDaniloC"). Look it up case-insensitively so /u/jdaniloc resolves to
		// the historic "JDaniloC" account.
		const escaped = username.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const doc = await UserModel.findOne({
			username: { $regex: `^${escaped}$`, $options: "i" },
		});
		return doc ? toEntity(doc) : null;
	}

	// skipcq: JS-0105
	async findById(userId: string): Promise<User | null> {
		await connectToDatabase();
		const doc = await UserModel.findById(userId);
		return doc ? toEntity(doc) : null;
	}

	// skipcq: JS-0105
	async searchByUsernamePrefix(
		prefix: string,
		limit: number,
	): Promise<Array<{ username: string; displayName?: string }>> {
		await connectToDatabase();
		if (!prefix) return [];
		// Anchor to the start of the string; escape regex metachars so a user's
		// input like "a.b" doesn't blow up the query plan or skip the index.
		const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const docs = await UserModel.find(
			{ username: { $regex: `^${escaped}`, $options: "i" } },
			{ username: 1, displayName: 1, _id: 0 },
		)
			.sort({ username: 1 })
			.limit(Math.max(1, Math.min(limit, 50)))
			.lean();
		return docs.map((found) => ({
			username: found.username,
			displayName: found.displayName,
		}));
	}

	// skipcq: JS-0105
	async findByUsernamePublic(username: string): Promise<PublicUserDTO | null> {
		await connectToDatabase();
		// Project only the safe fields. We still need showBelief in the query so
		// we can decide whether to surface belief, but it never leaves this method.
		// Case-insensitive match so historic mixed-case usernames resolve from a
		// lower-case slug in the URL.
		const escaped = username.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const doc = await UserModel.findOne(
			{ username: { $regex: `^${escaped}$`, $options: "i" } },
			{
				username: 1,
				displayName: 1,
				badges: 1,
				belief: 1,
				showBelief: 1,
				emailVerifiedAt: 1,
				createdAt: 1,
			},
		).lean();
		if (!doc) return null;
		return {
			username: doc.username,
			displayName: doc.displayName,
			badges: doc.badges ? [...doc.badges] : [],
			belief: doc.showBelief ? doc.belief : undefined,
			emailVerified: Boolean(
				(doc as { emailVerifiedAt?: Date }).emailVerifiedAt,
			),
			createdAt: (doc as { createdAt?: Date }).createdAt ?? new Date(0),
		};
	}

	// skipcq: JS-0105
	async findByUsernames(usernames: string[]): Promise<User[]> {
		if (usernames.length === 0) return [];
		await connectToDatabase();
		const docs = await UserModel.find({ username: { $in: usernames } });
		return docs.map(toEntity);
	}

	// skipcq: JS-0105
	async findManyByIds(userIds: string[]): Promise<User[]> {
		// Ids come from join rows and URL params; a malformed one would make
		// the whole $in throw a CastError, so it simply matches nobody.
		const ids = userIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
		if (ids.length === 0) return [];
		await connectToDatabase();
		const docs = await UserModel.find({ _id: { $in: ids } });
		return docs.map(toEntity);
	}

	// skipcq: JS-0105
	async findAll(): Promise<User[]> {
		await connectToDatabase();
		const docs = await UserModel.find({});
		return docs.map(toEntity);
	}

	// skipcq: JS-0105
	async findAllPaginated(page: number, pageSize: number): Promise<User[]> {
		await connectToDatabase();
		const docs = await UserModel.find({})
			.sort({ createdAt: -1 })
			.skip((page - 1) * pageSize)
			.limit(pageSize);
		return docs.map(toEntity);
	}

	// skipcq: JS-0105
	async findForModeration(opts: {
		q?: string;
		cursor?: AdminUserCursor | null;
		limit: number;
	}): Promise<{ items: AdminUserDTO[]; nextCursor: AdminUserCursor | null }> {
		await connectToDatabase();
		const limit = Math.max(1, Math.min(opts.limit, 100));
		const term = opts.q?.trim();

		// Strict-less-than on (createdAt, _id) using { createdAt: -1, _id: -1 }
		// sort. Split into the two OR branches so each remains sargable on the
		// compound index.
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

		const filter: Record<string, unknown> = { ...(cursorPred ?? {}) };
		if (term) {
			const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			const re = new RegExp(escaped, "i");
			filter.$or = [{ username: re }, { email: re }, { displayName: re }];
		}

		const docs = await UserModel.find(filter)
			.sort({ createdAt: -1, _id: -1 })
			.limit(limit + 1)
			.select(
				"_id username displayName email state moderator disabledAt disabledBy emailVerifiedAt createdAt",
			);

		const hasMore = docs.length > limit;
		const slice = hasMore ? docs.slice(0, limit) : docs;
		const items: AdminUserDTO[] = slice.map((found) => ({
			_id: String(found._id),
			username: found.username,
			displayName: found.displayName,
			email: found.email,
			state: found.state,
			moderator: Boolean(found.moderator),
			disabled: Boolean(found.disabledAt),
			emailVerified: Boolean(
				(found as { emailVerifiedAt?: Date }).emailVerifiedAt,
			),
			disabledAt: found.disabledAt,
			disabledBy: found.disabledBy,
			createdAt: found.createdAt as Date,
		}));
		const last = items[items.length - 1];
		const nextCursor =
			hasMore && last ? { createdAt: last.createdAt, id: last._id } : null;
		return { items, nextCursor };
	}

	// skipcq: JS-0105
	async create(user: Omit<User, "_id"> & { _id?: string }): Promise<User> {
		await connectToDatabase();
		const { _id, ...fields } = user;
		try {
			const doc = await UserModel.create(
				_id === undefined
					? fields
					: { ...fields, _id: new mongoose.Types.ObjectId(_id) },
			);
			return toEntity(doc);
		} catch (err) {
			// A unique index (_id, email or username) lost a race with another write.
			if ((err as { code?: number }).code === 11000) {
				const field = Object.keys(
					(err as { keyPattern?: object }).keyPattern ?? {},
				)[0];
				if (field === "email") throw new Error("Email already registered");
				if (field === "_id") throw new Error("User id already taken");
				throw new Error("Username already taken");
			}
			throw err;
		}
	}

	// skipcq: JS-0105
	async updatePasswordById(
		userId: string,
		password: string,
		opts?: { expectedHash?: string },
	): Promise<number | null> {
		await connectToDatabase();
		if (!mongoose.Types.ObjectId.isValid(userId)) return null;
		// One atomic write: the new hash and the session-version bump land
		// together, so no session can be minted against the new password at
		// the old version. `expectedHash` makes it a compare-and-set.
		const doc = await UserModel.findOneAndUpdate(
			{
				_id: userId,
				...(opts?.expectedHash !== undefined
					? { password: opts.expectedHash }
					: {}),
			},
			{ $set: { password }, $inc: { sessionVersion: 1 } },
			{ returnDocument: "after", projection: { sessionVersion: 1 } },
		).lean();
		return doc ? (doc.sessionVersion ?? 0) : null;
	}

	// skipcq: JS-0105
	async update(
		email: string,
		data: Partial<Omit<User, "_id" | "email">>,
	): Promise<User | null> {
		await connectToDatabase();
		const doc = await UserModel.findOneAndUpdate(
			{ email: email.toLowerCase() },
			{ $set: data },
			{ returnDocument: "after" },
		);
		return doc ? toEntity(doc) : null;
	}

	// skipcq: JS-0105
	async markTutorialCompleted(email: string, name: string): Promise<void> {
		await connectToDatabase();
		await UserModel.updateOne(
			{ email: email.toLowerCase() },
			{ $addToSet: { tutorialsCompleted: name } },
		);
	}

	// skipcq: JS-0105
	async addBadges(userId: string, badgeIds: string[]): Promise<string[]> {
		if (badgeIds.length === 0) return [];
		await connectToDatabase();
		const before = await UserModel.findOne({ _id: userId }, { badges: 1 });
		if (!before) return [];
		const existing = new Set(before.badges ?? []);
		const fresh = badgeIds.filter((id) => !existing.has(id));
		if (fresh.length === 0) return [];
		await UserModel.updateOne(
			{ _id: userId },
			{ $addToSet: { badges: { $each: fresh } } },
		);
		return fresh;
	}

	// skipcq: JS-0105
	async setDisabled(
		email: string,
		disabled: boolean,
		by: string | null,
	): Promise<User | null> {
		await connectToDatabase();
		// A plain `update` only $sets — re-enabling must $unset the fields so the
		// login block (which keys on `disabledAt` being present) actually lifts.
		// Disabling also bumps sessionVersion, so a later re-enable doesn't
		// revive cookies that never got rejected while the account was off.
		const update = disabled
			? {
					$set: { disabledAt: new Date(), disabledBy: by ?? "" },
					$inc: { sessionVersion: 1 },
				}
			: { $unset: { disabledAt: "", disabledBy: "" } };
		const doc = await UserModel.findOneAndUpdate(
			{ email: email.toLowerCase() },
			update,
			{ returnDocument: "after" },
		);
		return doc ? toEntity(doc) : null;
	}

	// skipcq: JS-0105
	async delete(email: string): Promise<void> {
		await connectToDatabase();
		await UserModel.deleteOne({ email: email.toLowerCase() });
	}

	// skipcq: JS-0105
	async deleteById(userId: string): Promise<boolean> {
		await connectToDatabase();
		if (!mongoose.Types.ObjectId.isValid(userId)) return false;
		const res = await UserModel.deleteOne({ _id: userId });
		return res.deletedCount > 0;
	}

	// skipcq: JS-0105
	async beginDeletion(
		userId: string,
		snapshot: { communityIds: string[]; discussionIds: string[] },
	): Promise<UserDeletion | null> {
		await connectToDatabase();
		// $min keeps the first attempt's timestamp; $addToSet merges this
		// attempt's ids with any a previous (failed) attempt already stored.
		const doc = await UserModel.findOneAndUpdate(
			{ _id: userId },
			{
				$min: { "deletion.requestedAt": new Date() },
				$addToSet: {
					"deletion.communityIds": { $each: snapshot.communityIds },
					"deletion.discussionIds": { $each: snapshot.discussionIds },
				},
			},
			{ returnDocument: "after" },
		);
		return doc ? (toEntity(doc).deletion ?? null) : null;
	}

	// skipcq: JS-0105
	async findPendingDeletions(
		requestedBefore: Date,
		limit: number,
	): Promise<User[]> {
		await connectToDatabase();
		const docs = await UserModel.find({
			"deletion.requestedAt": { $lte: requestedBefore },
		})
			.sort({ "deletion.requestedAt": 1 })
			.limit(limit);
		return docs.map(toEntity);
	}

	// skipcq: JS-0105
	async isUsernameHeld(username: string): Promise<boolean> {
		await connectToDatabase();
		// Same case-insensitive match as findByUsername.
		const pattern = {
			$regex: `^${username.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
			$options: "i",
		};
		const doc = await UserModel.exists({
			$or: [{ username: pattern }, { renameFrom: pattern }],
		});
		return doc !== null;
	}

	// skipcq: JS-0105
	async clearRenameFrom(userId: string): Promise<void> {
		await connectToDatabase();
		await UserModel.updateOne({ _id: userId }, { $unset: { renameFrom: "" } });
	}

	// skipcq: JS-0105
	async beginRename(
		userId: string,
		from: string,
		to: string,
	): Promise<User | null> {
		await connectToDatabase();
		try {
			const doc = await UserModel.findOneAndUpdate(
				{
					_id: userId,
					username: from,
					renameFrom: { $exists: false },
					// Re-checked here, atomically: a deletion or disable that landed
					// after the caller read the account must win.
					deletion: { $exists: false },
					disabledAt: { $exists: false },
				},
				{ $set: { username: to, renameFrom: from } },
				{ returnDocument: "after" },
			);
			return doc ? toEntity(doc) : null;
		} catch (err) {
			// Another account claimed the slug between the availability check
			// and this write (unique index on username).
			if ((err as { code?: number }).code === 11000) {
				throw new Error("Username already taken");
			}
			throw err;
		}
	}

	// skipcq: JS-0105
	async findPendingRenames(limit: number): Promise<User[]> {
		await connectToDatabase();
		// Disabled accounts can't be renamed (UpdateUsernameUseCase refuses
		// them), so they'd fail every run; they resume once re-enabled.
		const docs = await UserModel.find({
			renameFrom: { $exists: true },
			deletion: { $exists: false },
			disabledAt: { $exists: false },
		})
			.sort({ _id: 1 })
			.limit(limit);
		return docs.map(toEntity);
	}

	// skipcq: JS-0105
	async replaceDisabledBy(from: string, to: string): Promise<number> {
		await connectToDatabase();
		const res = await UserModel.updateMany(
			{ disabledBy: from },
			{ $set: { disabledBy: to } },
		);
		return res.modifiedCount ?? 0;
	}

	// skipcq: JS-0105
	async setEmailVerified(userId: string, when: Date): Promise<void> {
		await connectToDatabase();
		await UserModel.updateOne(
			{ _id: userId },
			{ $set: { emailVerifiedAt: when } },
		);
	}

	// skipcq: JS-0105
	async setPendingEmail(userId: string, newEmail: string): Promise<void> {
		await connectToDatabase();
		await UserModel.updateOne(
			{ _id: userId },
			{ $set: { pendingEmail: newEmail.toLowerCase().trim() } },
		);
	}

	// skipcq: JS-0105
	async clearPendingEmail(userId: string): Promise<void> {
		await connectToDatabase();
		await UserModel.updateOne(
			{ _id: userId },
			{ $unset: { pendingEmail: "" } },
		);
	}

	// skipcq: JS-0105
	async promotePendingEmail(userId: string, when: Date): Promise<void> {
		await connectToDatabase();
		const doc = await UserModel.findById(userId);
		if (!doc?.pendingEmail) return;
		doc.email = doc.pendingEmail;
		doc.emailVerifiedAt = when;
		doc.pendingEmail = undefined;
		await doc.save();
	}

	// skipcq: JS-0105
	async findByEmailOrPendingEmail(email: string): Promise<User | null> {
		await connectToDatabase();
		const address = email.toLowerCase().trim();
		const doc = await UserModel.findOne({
			$or: [{ email: address }, { pendingEmail: address }],
		});
		return doc ? toEntity(doc) : null;
	}
}
