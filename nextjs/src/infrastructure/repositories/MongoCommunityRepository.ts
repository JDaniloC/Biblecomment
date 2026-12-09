import {
	ICommunityRepository,
	ListCommunitiesParams,
	ListCommunitiesResult,
} from "@/domain/repositories/ICommunityRepository";
import { Community } from "@/domain/entities/Community";
import {
	CommunityModel,
	ICommunityDocument,
} from "@/infrastructure/database/models/CommunityModel";
import { connectToDatabase } from "@/infrastructure/database/connection";
import { escapeRegExp } from "@/lib/escape-regexp";
import mongoose from "mongoose";

function toEntity(doc: ICommunityDocument): Community {
	return {
		_id: doc._id?.toString(),
		slug: doc.slug,
		name: doc.name,
		description: doc.description,
		createdBy: doc.createdBy,
		memberCount: doc.memberCount,
		// Older docs predate followerCount; treat absence as zero so existing
		// communities don't render NaN until the migration script touches them.
		followerCount: doc.followerCount ?? 0,
		createdAt: doc.createdAt,
		updatedAt: doc.updatedAt,
	};
}

export class MongoCommunityRepository implements ICommunityRepository {
	async create(
		input: Omit<
			Community,
			"_id" | "createdAt" | "updatedAt" | "memberCount" | "followerCount"
		>,
	): Promise<Community> {
		await connectToDatabase();
		const doc = await CommunityModel.create({
			slug: input.slug.toLowerCase(),
			name: input.name,
			description: input.description ?? "",
			createdBy: input.createdBy,
			memberCount: 0,
			followerCount: 0,
		});
		return toEntity(doc);
	}

	async findById(id: string): Promise<Community | null> {
		await connectToDatabase();
		const doc = await CommunityModel.findById(id);
		return doc ? toEntity(doc) : null;
	}

	async findBySlug(slug: string): Promise<Community | null> {
		await connectToDatabase();
		const doc = await CommunityModel.findOne({ slug: slug.toLowerCase() });
		return doc ? toEntity(doc) : null;
	}

	async list(params: ListCommunitiesParams): Promise<ListCommunitiesResult> {
		await connectToDatabase();
		const page = Math.max(1, params.page);
		const pageSize = Math.max(1, Math.min(params.pageSize, 100));
		const filter: Record<string, unknown> = {};
		if (params.query && params.query.trim().length > 0) {
			// Anchored prefix on slug + case-insensitive substring on name. Avoids
			// pulling in $text to keep results predictable for short queries.
			const escaped = escapeRegExp(params.query.trim());
			filter.$or = [
				{ slug: { $regex: `^${escaped.toLowerCase()}` } },
				{ name: { $regex: escaped, $options: "i" } },
			];
		}
		const [docs, total] = await Promise.all([
			CommunityModel.find(filter)
				.sort({ memberCount: -1, createdAt: -1 })
				.skip((page - 1) * pageSize)
				.limit(pageSize),
			CommunityModel.countDocuments(filter),
		]);
		return { items: docs.map(toEntity), total };
	}

	async countCreatedBy(userId: string): Promise<number> {
		await connectToDatabase();
		return CommunityModel.countDocuments({ createdBy: userId });
	}

	async listCreatedBy(userId: string): Promise<Community[]> {
		await connectToDatabase();
		const docs = await CommunityModel.find({ createdBy: userId }).sort({
			createdAt: 1,
		});
		return docs.map(toEntity);
	}

	async setCreatedBy(id: string, userId: string): Promise<void> {
		await connectToDatabase();
		await CommunityModel.updateOne(
			{ _id: id },
			{ $set: { createdBy: userId } },
		);
	}

	// skipcq: JS-0105
	async updateDetails(
		id: string,
		details: { name: string; description: string },
	): Promise<Community | null> {
		await connectToDatabase();
		const doc = await CommunityModel.findByIdAndUpdate(
			id,
			{ $set: { name: details.name, description: details.description } },
			{ returnDocument: "after" },
		);
		return doc ? toEntity(doc) : null;
	}

	async setCounters(
		id: string,
		counters: { memberCount: number; followerCount: number },
	): Promise<void> {
		if (!mongoose.Types.ObjectId.isValid(id)) return;
		await connectToDatabase();
		// Only touch the row when a counter actually changes: Mongoose
		// timestamps bump updatedAt, which is the sitemap's community lastmod.
		await CommunityModel.updateOne(
			{
				_id: id,
				$or: [
					{ memberCount: { $ne: counters.memberCount } },
					{ followerCount: { $ne: counters.followerCount } },
				],
			},
			{
				$set: {
					memberCount: counters.memberCount,
					followerCount: counters.followerCount,
				},
			},
		);
	}

	async findManyByIds(ids: string[]): Promise<Community[]> {
		if (ids.length === 0) return [];
		await connectToDatabase();
		const docs = await CommunityModel.find({ _id: { $in: ids } });
		return docs.map(toEntity);
	}

	async incrementMemberCount(id: string, delta: number): Promise<void> {
		await connectToDatabase();
		await CommunityModel.updateOne(
			{ _id: id },
			{ $inc: { memberCount: delta } },
		);
	}

	async incrementFollowerCount(id: string, delta: number): Promise<void> {
		await connectToDatabase();
		await CommunityModel.updateOne(
			{ _id: id },
			{ $inc: { followerCount: delta } },
		);
	}

	// `this` is unused but this method has to live on the class to satisfy
	// ICommunityRepository — DeepSource JS-0105 here is a false positive.
	// skipcq: JS-0105
	async deleteById(id: string): Promise<boolean> {
		await connectToDatabase();
		const result = await CommunityModel.deleteOne({ _id: id });
		return (result.deletedCount ?? 0) > 0;
	}
}
