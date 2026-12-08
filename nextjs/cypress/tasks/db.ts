/**
 * DB tasks invoked from Cypress via cy.task("db:*", ...).
 * These run in the Node-side of Cypress, NOT in the browser.
 *
 * They connect to the Mongo instance pointed to by MONGODB_URI
 * (which MUST be a test database — never prod). Each task reuses
 * a single Mongoose connection across the test run.
 */

import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { assertLocalMongoUri } from "./safety";

let connected = false;

async function ensureConnected(): Promise<void> {
	if (connected) return;
	const uri = process.env.MONGODB_URI;
	// Hard-stop if the URI isn't local. This guard is the last line of
	// defense against cy.task("db:reset") wiping a production database
	// when MONGODB_URI is inherited from .env or the shell.
	assertLocalMongoUri(uri, "Cypress db.ts");
	mongoose.set("strictQuery", false);
	await mongoose.connect(uri!);
	connected = true;
}

/**
 * Every guided-tour id. Kept in sync (by hand) with the TUTORIALS registry
 * in src/lib/tutorial-config.ts — we don't import from src to keep the
 * Cypress Node side self-contained. If a tour is added/renamed/bumped there,
 * mirror it here.
 *
 * Used as the DEFAULT for a seeded user's `tutorialsCompleted` when the seed
 * does not specify one: by marking every tour as already finished, the
 * driver.js auto-start (<PageTutorial>/ChapterClient) stays closed so its
 * pointer-events:none overlay + .driver-popover never block cy.click()/
 * visibility assertions in specs that aren't about tutorials.
 *
 * A spec that DOES want a tour to auto-open must opt in by passing an
 * explicit `tutorialsCompleted` that omits the relevant id — e.g. `[]` to
 * show ALL tours (see tutorial.cy.ts, page-tutorials.cy.ts).
 */
const ALL_TUTORIAL_IDS = [
	"home-v1",
	"chapter-v1",
	"communities-v1",
	"discussions-v1",
	"profile-v1",
];

const COLLECTIONS = [
	"users",
	"books",
	"verses",
	"comments",
	"commentlikes",
	"commentreports",
	"verifiedtexts",
	"discussions",
	"discussionanswers",
	"discussionlikes",
	"notifications",
	"passwordresettokens",
	"userchapterreads",
	"follows",
	"communities",
	"communitymemberships",
	"communityfollows",
	"emailverificationtokens",
	"pushsubscriptions",
	"readingsessions",
	"readingreminderpreferences",
	"accounterasures",
];

export async function resetDatabase(): Promise<void> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	for (const name of COLLECTIONS) {
		try {
			await db.collection(name).deleteMany({});
		} catch {
			// Collection may not exist yet — fine.
		}
	}
}

export interface SeedUser {
	email: string;
	username: string;
	password: string;
	moderator?: boolean;
	state?: string;
	belief?: string;
	/** Opt-in flag: when true, the public /u/[username] page exposes `belief`. */
	showBelief?: boolean;
	/** Unlocked badge IDs (catalog ids from src/lib/badges/catalog.ts). */
	badges?: string[];
	tutorialsCompleted?: string[];
	/**
	 * Email-verification state. Defaults to `true` so the verification gate
	 * (CreateComment, CreateDiscussion, AddAnswer, CreateCommunity) doesn't
	 * block every existing test. Set to `false` for specs that exercise the
	 * unverified-user flow.
	 */
	emailVerified?: boolean;
	/** Pending email-change address awaiting confirmation. Rarely used in tests. */
	pendingEmail?: string;
	/** Seeds an account a moderator disabled (`disabledAt` set). */
	disabled?: boolean;
}

export interface SeedBook {
	abbrev: string;
	name: string;
	chapters: number;
	testament: string;
	group: string;
	author: string;
}

export interface SeedVerse {
	abbrev: string;
	chapter: number;
	verseNumber: number;
	text: string;
	reference?: string;
}

export interface SeedCommunity {
	slug: string;
	name: string;
	description?: string;
	/** username of the creator; resolved to User._id at seed time. */
	createdBy: string;
	memberCount?: number;
}

export interface SeedCommunityMembership {
	username: string;
	communitySlug: string;
	status: "pending" | "approved";
	role?: "member" | "moderator";
}

export interface SeedCommunityFollow {
	username: string;
	communitySlug: string;
}

export interface SeedPayload {
	users?: SeedUser[];
	books?: SeedBook[];
	verses?: SeedVerse[];
	communities?: SeedCommunity[];
	communityMemberships?: SeedCommunityMembership[];
	communityFollows?: SeedCommunityFollow[];
}

export interface FoundUser {
	exists: boolean;
	passwordHashLength: number;
	username: string | null;
	tutorialsCompleted: string[];
	/** Bumped by a password change/reset and by a disable; absent = 0. */
	sessionVersion: number;
	pendingEmail: string | null;
}

export async function findUserByEmail(email: string): Promise<FoundUser> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const doc = await db
		.collection("users")
		.findOne({ email: email.toLowerCase().trim() });
	if (!doc) {
		return {
			exists: false,
			passwordHashLength: 0,
			username: null,
			tutorialsCompleted: [],
			sessionVersion: 0,
			pendingEmail: null,
		};
	}
	return {
		exists: true,
		passwordHashLength:
			typeof doc.password === "string" ? doc.password.length : 0,
		username: typeof doc.username === "string" ? doc.username : null,
		tutorialsCompleted: Array.isArray(doc.tutorialsCompleted)
			? (doc.tutorialsCompleted as string[])
			: [],
		sessionVersion:
			typeof doc.sessionVersion === "number" ? doc.sessionVersion : 0,
		pendingEmail:
			typeof doc.pendingEmail === "string" ? doc.pendingEmail : null,
	};
}

export interface InsertResetTokenInput {
	email: string;
	rawToken: string;
	expiresAt: string; // ISO date
}

/** Inserts a password reset token tied to the user with `email`. */
export async function insertResetToken(
	input: InsertResetTokenInput,
): Promise<void> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const user = await db
		.collection("users")
		.findOne({ email: input.email.toLowerCase().trim() });
	if (!user) throw new Error(`insertResetToken: user ${input.email} not found`);

	const tokenHash = crypto
		.createHash("sha256")
		.update(input.rawToken)
		.digest("hex");
	await db.collection("passwordresettokens").insertOne({
		userId: user._id.toString(),
		tokenHash,
		expiresAt: new Date(input.expiresAt),
		createdAt: new Date(),
	});
}

export interface InsertEmailVerificationTokenInput {
	/** Current e-mail of the account the token belongs to. */
	email: string;
	rawToken: string;
	/**
	 * Address the link confirms: the account's own e-mail (first-time
	 * verification) or its pendingEmail (an e-mail change).
	 */
	tokenEmail: string;
	expiresAt: string; // ISO date
}

/**
 * Inserts an e-mail verification token, as RequestEmailChange would, without
 * going through the per-IP rate-limited request action.
 */
export async function insertEmailVerificationToken(
	input: InsertEmailVerificationTokenInput,
): Promise<null> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const user = await db
		.collection("users")
		.findOne({ email: input.email.toLowerCase().trim() });
	if (!user) {
		throw new Error(
			`insertEmailVerificationToken: user ${input.email} not found`,
		);
	}
	const tokenHash = crypto
		.createHash("sha256")
		.update(input.rawToken)
		.digest("hex");
	await db.collection("emailverificationtokens").insertOne({
		userId: user._id.toString(),
		email: input.tokenEmail.toLowerCase().trim(),
		tokenHash,
		expiresAt: new Date(input.expiresAt),
		createdAt: new Date(),
	});
	return null;
}

export async function getUserBadges(email: string): Promise<string[]> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const user = await db
		.collection("users")
		.findOne({ email: email.toLowerCase().trim() });
	if (!user) return [];
	return Array.isArray(user.badges) ? (user.badges as string[]) : [];
}

export interface SeedCommentInput {
	username: string;
	/** Verse identifiers — needs a verse seeded via seedDb so we can resolve the id. */
	abbrev: string;
	chapter: number;
	verseNumber: number;
	bookReference?: string;
	text: string;
	tags?: string[];
	/** Backdate the comment (ISO string); sets both createdAt and updatedAt. */
	createdAt?: string;
	onTitle?: boolean;
	/** Seeds a soft-hidden comment. */
	hiddenReason?: "moderator" | "account-disabled";
	/** Seeds a comment carrying the verification seal. */
	verified?: boolean;
	verifiedBy?: string;
	/** Seeds the field old comments posted inside a community carry. */
	communitySlug?: string;
}

/**
 * Insert a comment row directly into Mongo, bypassing the API. Useful for
 * tests that need pre-existing content (feed assertions, profile timeline)
 * without driving through the UI/auth.
 */
export async function seedComment(
	input: SeedCommentInput,
): Promise<{ id: string }> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const verse = await db.collection("verses").findOne({
		abbrev: input.abbrev,
		chapter: input.chapter,
		verseNumber: input.verseNumber,
	});
	if (!verse) {
		throw new Error(
			`seedComment: verse ${input.abbrev} ${input.chapter}:${input.verseNumber} not found — seed it via cy.seedDb first.`,
		);
	}
	const now = input.createdAt ? new Date(input.createdAt) : new Date();
	const doc = {
		verseId: verse._id,
		username: input.username,
		onTitle: input.onTitle ?? false,
		bookReference:
			input.bookReference ??
			`${input.abbrev} ${input.chapter}:${input.verseNumber}`,
		text: input.text,
		tags: input.tags ?? ["devocional"],
		...(input.communitySlug ? { communitySlug: input.communitySlug } : {}),
		verified: input.verified ?? false,
		createdAt: now,
		updatedAt: now,
		...(input.verified
			? { verifiedBy: input.verifiedBy ?? "mod", verifiedAt: now }
			: {}),
		...(input.hiddenReason
			? { hiddenAt: now, hiddenBy: "mod", hiddenReason: input.hiddenReason }
			: {}),
	};
	const result = await db.collection("comments").insertOne(doc);
	return { id: result.insertedId.toString() };
}

/**
 * Put a comment in the state an edit leaves a verified one in, for an author who
 * has no account to sign in with.
 */
export async function keepVerifiedText(input: {
	id: string;
	text: string;
	newText: string;
}): Promise<null> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const commentId = new mongoose.Types.ObjectId(input.id);
	await db
		.collection("comments")
		.updateOne(
			{ _id: commentId },
			{ $set: { text: input.newText, verified: false } },
		);
	await db
		.collection("verifiedtexts")
		.insertOne({ commentId, text: input.text, editedAt: new Date() });
	return null;
}

/** Every text kept from before an edit removed a verification seal. */
export async function verifiedTexts(): Promise<string[]> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const docs = await db.collection("verifiedtexts").find().toArray();
	return docs.map((doc) => doc.text as string);
}

/**
 * Insert a discussion as an older version of the app stored it: no title and no
 * link to a comment.
 */
export async function seedLegacyDiscussion(input: {
	username: string;
	question: string;
	verseText?: string;
}): Promise<{ id: string }> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const now = new Date();
	const result = await db.collection("discussions").insertOne({
		bookAbbrev: "gn",
		username: input.username,
		verseReference: "alice gn 1:1",
		verseText: input.verseText ?? "",
		commentText: "",
		question: input.question,
		answersCount: 0,
		likeCount: 0,
		createdAt: now,
		updatedAt: now,
	});
	return { id: result.insertedId.toString() };
}

/**
 * Force a discussion's stored `likeCount` to a specific value. The list/sort
 * endpoints read this pre-aggregated counter (Phase 3.5), so this lets a spec
 * make "Mais curtidas" ordering deterministic without driving the like UI.
 */
export async function setDiscussionLikeCount(input: {
	discussionId: string;
	likeCount: number;
}): Promise<void> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	if (!mongoose.Types.ObjectId.isValid(input.discussionId)) {
		throw new Error(
			`setDiscussionLikeCount: invalid discussionId ${input.discussionId}`,
		);
	}
	await db
		.collection("discussions")
		.updateOne(
			{ _id: new mongoose.Types.ObjectId(input.discussionId) },
			{ $set: { likeCount: input.likeCount } },
		);
}

export async function seedChapterRead(input: {
	email: string;
	abbrev: string;
	chapter: number;
}): Promise<void> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const user = await db
		.collection("users")
		.findOne({ email: input.email.toLowerCase().trim() });
	if (!user) throw new Error(`seedChapterRead: user ${input.email} not found`);
	await db.collection("userchapterreads").updateOne(
		{
			userId: user._id.toString(),
			abbrev: input.abbrev.toLowerCase(),
			chapter: input.chapter,
		},
		{ $setOnInsert: { readAt: new Date() } },
		{ upsert: true },
	);
}

export async function countChapterReads(email: string): Promise<number> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const user = await db
		.collection("users")
		.findOne({ email: email.toLowerCase().trim() });
	if (!user) return 0;
	return db
		.collection("userchapterreads")
		.countDocuments({ userId: user._id.toString() });
}

/** Total likes given by `email` across all comments. */
export async function countCommentLikesByUser(email: string): Promise<number> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const user = await db
		.collection("users")
		.findOne({ email: email.toLowerCase().trim() });
	if (!user) return 0;
	return db
		.collection("commentlikes")
		.countDocuments({ userId: user._id.toString() });
}

/** Total likes received by a single comment (rows in commentlikes for that id). */
export async function countLikesForComment(commentId: string): Promise<number> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	if (!mongoose.Types.ObjectId.isValid(commentId)) return 0;
	return db
		.collection("commentlikes")
		.countDocuments({ commentId: new mongoose.Types.ObjectId(commentId) });
}

/** Total reports filed by a user across all comments. */
export async function countCommentReportsByUser(
	email: string,
): Promise<number> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const user = await db
		.collection("users")
		.findOne({ email: email.toLowerCase().trim() });
	if (!user) return 0;
	return db
		.collection("commentreports")
		.countDocuments({ userId: user._id.toString() });
}

/** Number of soft-hidden comments authored by `username`. */
export async function countHiddenCommentsByUsername(
	username: string,
): Promise<number> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	return db
		.collection("comments")
		.countDocuments({ username, hiddenAt: { $ne: null } });
}

/** Total reports filed against a single comment. */
export async function countReportsForComment(
	commentId: string,
): Promise<number> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	if (!mongoose.Types.ObjectId.isValid(commentId)) return 0;
	return db
		.collection("commentreports")
		.countDocuments({ commentId: new mongoose.Types.ObjectId(commentId) });
}

/** Total answers a user has authored across all discussions. */
export async function countAnswersByUser(email: string): Promise<number> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const user = await db
		.collection("users")
		.findOne({ email: email.toLowerCase().trim() });
	if (!user) return 0;
	return db
		.collection("discussionanswers")
		.countDocuments({ userId: user._id.toString() });
}

/** Number of answers attached to a single discussion. */
export async function countAnswersForDiscussion(
	discussionId: string,
): Promise<number> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	if (!mongoose.Types.ObjectId.isValid(discussionId)) return 0;
	return db.collection("discussionanswers").countDocuments({
		discussionId: new mongoose.Types.ObjectId(discussionId),
	});
}

/** Counts password reset tokens for a given email (active + expired). */
export async function countResetTokensForEmail(email: string): Promise<number> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const user = await db
		.collection("users")
		.findOne({ email: email.toLowerCase().trim() });
	if (!user) return 0;
	return db
		.collection("passwordresettokens")
		.countDocuments({ userId: user._id.toString() });
}

export async function seedDatabase(payload: SeedPayload): Promise<void> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");

	if (payload.users?.length) {
		const docs = await Promise.all(
			payload.users.map(async (u) => {
				const verified = u.emailVerified !== false;
				return {
					email: u.email.toLowerCase().trim(),
					username: u.username,
					password: await bcrypt.hash(u.password, 12),
					state: u.state ?? "",
					belief: u.belief ?? "",
					showBelief: u.showBelief ?? false,
					badges: u.badges ?? [],
					moderator: u.moderator ?? false,
					// Default to "all tours finished" so they don't auto-open and
					// block unrelated specs. An explicit value (including []) is
					// respected so tutorial specs can force a tour to appear.
					tutorialsCompleted: u.tutorialsCompleted ?? ALL_TUTORIAL_IDS,
					...(verified ? { emailVerifiedAt: new Date() } : {}),
					...(u.disabled ? { disabledAt: new Date(), disabledBy: "mod" } : {}),
					...(u.pendingEmail
						? { pendingEmail: u.pendingEmail.toLowerCase().trim() }
						: {}),
					createdAt: new Date(),
					updatedAt: new Date(),
				};
			}),
		);
		await db.collection("users").insertMany(docs);
	}

	if (payload.books?.length) {
		await db.collection("books").insertMany(payload.books);
	}

	if (payload.verses?.length) {
		await db.collection("verses").insertMany(payload.verses);
	}

	// plan_community fixtures: resolve usernames → User._id (and slugs →
	// Community._id for memberships) since the storage uses ids.
	if (payload.communities?.length) {
		const usernames = [...new Set(payload.communities.map((c) => c.createdBy))];
		const userDocs = await db
			.collection("users")
			.find(
				{ username: { $in: usernames } },
				{ projection: { _id: 1, username: 1 } },
			)
			.toArray();
		const userIdByName = new Map(
			userDocs.map((u) => [u.username as string, String(u._id)]),
		);
		const docs = payload.communities.map((c) => ({
			slug: c.slug,
			name: c.name,
			description: c.description ?? "",
			createdBy: userIdByName.get(c.createdBy) ?? "",
			memberCount: c.memberCount ?? 0,
			createdAt: new Date(),
			updatedAt: new Date(),
		}));
		await db.collection("communities").insertMany(docs);
	}

	if (payload.communityFollows?.length) {
		const usernames = [
			...new Set(payload.communityFollows.map((f) => f.username)),
		];
		const userDocs = await db
			.collection("users")
			.find(
				{ username: { $in: usernames } },
				{ projection: { _id: 1, username: 1 } },
			)
			.toArray();
		const userIdByName = new Map(
			userDocs.map((u) => [u.username as string, String(u._id)]),
		);
		const slugs = [
			...new Set(payload.communityFollows.map((f) => f.communitySlug)),
		];
		const commDocs = await db
			.collection("communities")
			.find({ slug: { $in: slugs } }, { projection: { _id: 1, slug: 1 } })
			.toArray();
		const commIdBySlug = new Map(
			commDocs.map((c) => [c.slug as string, String(c._id)]),
		);
		const docs = payload.communityFollows.map((f) => ({
			userId: userIdByName.get(f.username) ?? "",
			communityId: commIdBySlug.get(f.communitySlug) ?? "",
			followedAt: new Date(),
		}));
		await db.collection("communityfollows").insertMany(docs);
		// Bump followerCount per community so the listing/detail headers
		// show the right number on first render.
		for (const slug of slugs) {
			const count = docs.filter(
				(d) => d.communityId === commIdBySlug.get(slug),
			).length;
			if (count === 0) continue;
			await db
				.collection("communities")
				.updateOne({ slug }, { $inc: { followerCount: count } });
		}
	}

	if (payload.communityMemberships?.length) {
		const usernames = [
			...new Set(payload.communityMemberships.map((m) => m.username)),
		];
		const userDocs = await db
			.collection("users")
			.find(
				{ username: { $in: usernames } },
				{ projection: { _id: 1, username: 1 } },
			)
			.toArray();
		const userIdByName = new Map(
			userDocs.map((u) => [u.username as string, String(u._id)]),
		);
		const slugs = [
			...new Set(payload.communityMemberships.map((m) => m.communitySlug)),
		];
		const commDocs = await db
			.collection("communities")
			.find({ slug: { $in: slugs } }, { projection: { _id: 1, slug: 1 } })
			.toArray();
		const commIdBySlug = new Map(
			commDocs.map((c) => [c.slug as string, String(c._id)]),
		);
		const docs = payload.communityMemberships.map((m) => ({
			userId: userIdByName.get(m.username) ?? "",
			communityId: commIdBySlug.get(m.communitySlug) ?? "",
			status: m.status,
			role: m.role ?? "member",
			joinedAt: new Date(),
		}));
		await db.collection("communitymemberships").insertMany(docs);
	}
}

/** User._id as a string, or null — capture it before deleting the user. */
export async function getUserId(email: string): Promise<string | null> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const doc = await db
		.collection("users")
		.findOne({ email: email.toLowerCase() }, { projection: { _id: 1 } });
	return doc ? String(doc._id) : null;
}

/**
 * Rows still pointing at a user, per collection. Takes the id/username
 * captured BEFORE the deletion (a lookup by email would find nobody
 * afterwards and report 0 for the wrong reason).
 */
export async function countUserRefs(input: {
	userId: string;
	username: string;
}): Promise<Record<string, number>> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const { userId, username } = input;
	const count = (name: string, filter: Record<string, unknown>) =>
		db.collection(name).countDocuments(filter);
	const entries: Array<[string, Promise<number>]> = [
		["communitymemberships", count("communitymemberships", { userId })],
		["communityfollows", count("communityfollows", { userId })],
		[
			"follows",
			count("follows", {
				$or: [{ followerId: userId }, { followingId: userId }],
			}),
		],
		["commentlikes", count("commentlikes", { userId })],
		["commentreports", count("commentreports", { userId })],
		["discussionlikes", count("discussionlikes", { userId })],
		["discussionanswers", count("discussionanswers", { userId })],
		["userchapterreads", count("userchapterreads", { userId })],
		["readingsessions", count("readingsessions", { userId })],
		["passwordresettokens", count("passwordresettokens", { userId })],
		["emailverificationtokens", count("emailverificationtokens", { userId })],
		["pushsubscriptions", count("pushsubscriptions", { username })],
		[
			"readingreminderpreferences",
			count("readingreminderpreferences", { username }),
		],
		[
			"notifications",
			count("notifications", {
				$or: [{ recipient: username }, { actor: username }],
			}),
		],
		["comments", count("comments", { username })],
		["discussions", count("discussions", { username })],
		["communitiesCreated", count("communities", { createdBy: userId })],
		["users", count("users", { username })],
	];
	const values = await Promise.all(entries.map(([, p]) => p));
	return Object.fromEntries(entries.map(([k], i) => [k, values[i]]));
}

/** Insert a user→user follow row (there is no API route, only a server action). */
export async function seedFollow(input: {
	follower: string;
	following: string;
}): Promise<null> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const ids = await db
		.collection("users")
		.find(
			{ username: { $in: [input.follower, input.following] } },
			{ projection: { _id: 1, username: 1 } },
		)
		.toArray();
	const idOf = (u: string) => {
		const doc = ids.find((d) => d.username === u);
		if (!doc) throw new Error(`seedFollow: user ${u} not seeded`);
		return String(doc._id);
	};
	const now = new Date();
	await db.collection("follows").insertOne({
		followerId: idOf(input.follower),
		followingId: idOf(input.following),
		createdAt: now,
		updatedAt: now,
	});
	return null;
}

export interface SeedDiscussionLikeInput {
	username: string;
	targetType: "discussion" | "answer";
	/** Discussion or answer id. */
	targetId: string;
}

/**
 * Insert a discussion/answer like row. Likes only exist as a server action
 * (no API route), the same reason seedFollow is a task.
 */
export async function seedDiscussionLike(
	input: SeedDiscussionLikeInput,
): Promise<null> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	if (!mongoose.Types.ObjectId.isValid(input.targetId)) {
		throw new Error(`seedDiscussionLike: invalid targetId ${input.targetId}`);
	}
	const user = await db
		.collection("users")
		.findOne({ username: input.username }, { projection: { _id: 1 } });
	if (!user)
		throw new Error(`seedDiscussionLike: user ${input.username} not seeded`);
	await db.collection("discussionlikes").insertOne({
		userId: String(user._id),
		targetType: input.targetType,
		targetId: new mongoose.Types.ObjectId(input.targetId),
		createdAt: new Date(),
	});
	return null;
}

/**
 * Deletion tombstones (accounterasures): all of them, or only the one of
 * `userId` (0 or 1).
 */
export async function countErasures(
	input?: { userId?: string } | null,
): Promise<number> {
	await ensureConnected();
	const db = mongoose.connection.db;
	if (!db) throw new Error("Mongoose connection has no db handle.");
	const userId = input?.userId;
	if (userId === undefined) {
		return db.collection("accounterasures").countDocuments({});
	}
	if (!/^[0-9a-f]{24}$/i.test(userId)) return 0;
	return db
		.collection("accounterasures")
		.countDocuments({ _id: new mongoose.Types.ObjectId(userId) });
}
