import { beforeEach, describe, expect, it, vi } from "vitest";
import { GetVerseCitationsUseCase } from "./GetVerseCitationsUseCase";
import type { Comment } from "@/domain/entities/Comment";
import type { Verse } from "@/domain/entities/Verse";

// Invented sentences: nothing here comes from a real comment.
const verse = (chapter: number, verseNumber: number): Verse => ({
	_id: `gn-${chapter}-${verseNumber}`,
	abbrev: "gn",
	chapter,
	verseNumber,
	text: "Texto de teste.",
	reference: `Gn ${chapter}:${verseNumber}`,
});

const VERSES = [verse(1, 1), verse(1, 2), verse(3, 1)];

const comment = (
	_id: string,
	on: Verse,
	text: string,
	extra: Partial<Comment> = {},
): Comment => ({
	_id,
	verseId: on._id ?? "",
	username: "alice",
	onTitle: false,
	bookReference: on.reference ?? "",
	text,
	tags: [],
	createdAt: new Date("2026-01-01T00:00:00Z"),
	...extra,
});

const [GN_1_1, GN_1_2, GN_3_1] = VERSES;

let stored: Comment[];
let index: Record<string, string[]>;

const citations = {
	index: vi.fn(() => Promise.resolve(index)),
	lastVerses: vi.fn(() => Promise.resolve(new Map([["gn 1", 31]]))),
};
const comments = {
	findManyByIds: vi.fn((ids: string[]) =>
		Promise.resolve(stored.filter((c) => ids.includes(c._id ?? ""))),
	),
};
const verses = {
	findByAbbrevChapterVerse: vi.fn(
		(abbrev: string, chapter: number, verseNumber: number) =>
			Promise.resolve(
				VERSES.find(
					(v) =>
						v.abbrev === abbrev &&
						v.chapter === chapter &&
						v.verseNumber === verseNumber,
				) ?? null,
			),
	),
	findManyByIds: vi.fn((ids: string[]) =>
		Promise.resolve(VERSES.filter((v) => ids.includes(v._id ?? ""))),
	),
};

/** Stores the comments and indexes all of them under Gn 1:2. */
const given = (...list: Comment[]) => {
	stored = list;
	index = { "gn 1:2": list.map((c) => c._id ?? "") };
};

const execute = (abbrev = "gn", chapter = 1, verseNumber = 2) =>
	new GetVerseCitationsUseCase(citations, comments, verses).execute(
		abbrev,
		chapter,
		verseNumber,
	);

const ids = async () => (await execute()).map((c) => c.commentId);

beforeEach(() => {
	vi.clearAllMocks();
	given();
});

describe("GetVerseCitationsUseCase", () => {
	it("touches nothing else when the index has no entry for the verse", async () => {
		index = { "gn 1:1": ["c1"] };

		expect(await execute()).toEqual([]);
		expect(comments.findManyByIds).not.toHaveBeenCalled();
		expect(verses.findByAbbrevChapterVerse).not.toHaveBeenCalled();
		expect(verses.findManyByIds).not.toHaveBeenCalled();
		expect(citations.lastVerses).not.toHaveBeenCalled();
	});

	it("is empty for a verse that does not exist", async () => {
		index = { "gn 9:9": ["c1"] };

		expect(await execute("gn", 9, 9)).toEqual([]);
		expect(comments.findManyByIds).not.toHaveBeenCalled();
	});

	it("says where each citing comment was written", async () => {
		given(
			comment("c1", GN_3_1, "Como já vimos em Gn 1:2, a terra era nova.", {
				username: "bob",
			}),
		);

		expect(await execute()).toEqual([
			{
				commentId: "c1",
				username: "bob",
				abbrev: "gn",
				chapter: 3,
				verse: 1,
				excerpt: {
					before: "Como já vimos em ",
					match: "Gn 1:2",
					after: ", a terra era nova.",
				},
			},
		]);
	});

	it("leaves out the verse's own comments", async () => {
		given(comment("own", GN_1_2, "O v. 2 descreve o cenário."));

		expect(await ids()).toEqual([]);
	});

	// An overview comment is stored under the chapter's first verse.
	it("keeps an overview comment stored under that same verse", async () => {
		given(
			comment("overview", GN_1_1, "A abertura (vv. 1-3) prepara o resto.", {
				onTitle: true,
			}),
		);
		index = { "gn 1:1": ["overview"] };

		const found = await execute("gn", 1, 1);

		expect(found.map((c) => c.commentId)).toEqual(["overview"]);
		expect(found[0].chapter).toBe(1);
		expect(found[0].verse).toBeUndefined();
	});

	it("leaves out hidden comments", async () => {
		given(
			comment("hidden", GN_3_1, "Este também cita Gn 1:2.", {
				hiddenAt: new Date(),
				hiddenReason: "moderator",
			}),
		);

		expect(await ids()).toEqual([]);
	});

	it("leaves out a comment that was deleted after the index was built", async () => {
		given(comment("kept", GN_3_1, "Veja Gn 1:2."));
		index = { "gn 1:2": ["gone", "kept"] };

		expect(await ids()).toEqual(["kept"]);
	});

	it("leaves out a comment whose current text no longer cites the verse", async () => {
		given(comment("edited", GN_3_1, "O texto foi reescrito sem a citação."));

		expect(await ids()).toEqual([]);
	});

	it("leaves out a comment whose verse is gone", async () => {
		given(comment("orphan", verse(5, 5), "Veja Gn 1:2."));

		expect(await ids()).toEqual([]);
	});

	it("lists the newest first", async () => {
		given(
			comment("old", GN_3_1, "Veja Gn 1:2.", {
				createdAt: new Date("2025-01-01T00:00:00Z"),
			}),
			comment("new", GN_1_1, "O v. 2 completa a frase.", {
				createdAt: new Date("2026-06-01T00:00:00Z"),
			}),
		);

		expect(await ids()).toEqual(["new", "old"]);
	});

	it("lists a comment once, however often it cites the verse", async () => {
		given(comment("twice", GN_3_1, "Veja Gn 1:2 e outra vez Gn 1:2."));

		expect(await ids()).toEqual(["twice"]);
	});
});
