// Server actions and API routes publish and edit through these use cases, so
// this is where the limits of the screens hold for all of them.
import { describe, expect, it, vi } from "vitest";
import { CreateCommentUseCase, UpdateCommentUseCase } from "./CommentUseCases";
import {
	AddAnswerUseCase,
	CreateDiscussionUseCase,
	UpdateAnswerUseCase,
	UpdateDiscussionUseCase,
} from "./DiscussionUseCases";

const user = { username: "alice", emailVerifiedAt: new Date() };
const users = { findByUsername: () => Promise.resolve(user) } as never;
const comment = { _id: "c1", username: "alice", text: "Nota.", tags: [] };
const discussion = { _id: "d1", username: "alice", bookAbbrev: "gn" };
const answer = {
	_id: "a1",
	discussionId: "d1",
	userId: "u1",
	username: "alice",
};

type Publish = (value: never) => Promise<unknown>;

/** One publish or edit path, with the spy that stands for what it stores. */
function paths() {
	const write = vi.fn((..._args: unknown[]) =>
		Promise.resolve({ ...discussion }),
	);
	const comments = {
		create: write,
		update: write,
		findById: () => Promise.resolve(comment),
	} as never;
	const discussions = {
		create: write,
		update: write,
		findById: () => Promise.resolve(discussion),
		incrementAnswersCount: () => Promise.resolve(),
	} as never;
	const answers = {
		add: write,
		update: write,
		findById: () => Promise.resolve(answer),
		findByDiscussion: () => Promise.resolve([]),
	} as never;
	const verses = {
		findById: () => Promise.resolve({ _id: "v1", reference: "Gn 1:1" }),
	} as never;

	const createComment: Publish = ({ text = "Nota.", tags = [] }) =>
		new CreateCommentUseCase(comments, verses, users).execute({
			verseId: "v1",
			username: "alice",
			text,
			tags,
		});
	const updateComment: Publish = ({ text = "Nota.", tags = [] }) =>
		new UpdateCommentUseCase(comments, users).execute(
			"c1",
			"alice",
			text,
			tags,
		);
	const createDiscussion: Publish = ({
		title = "Título",
		body = "Corpo",
		bookAbbrev = "gn",
		commentId = "c1",
	}) =>
		new CreateDiscussionUseCase(discussions, comments, users).execute({
			bookAbbrev,
			username: "alice",
			commentId,
			title,
			body,
		});
	const updateDiscussion: Publish = ({ title = "Título", body = "Corpo" }) =>
		new UpdateDiscussionUseCase(discussions).execute("d1", "alice", false, {
			title,
			body,
		});
	const addAnswer: Publish = ({ text = "Resposta" }) =>
		new AddAnswerUseCase(discussions, answers, users).execute(
			"d1",
			"u1",
			"alice",
			text,
		);
	const updateAnswer: Publish = ({ text = "Resposta" }) =>
		new UpdateAnswerUseCase(discussions, answers).execute(
			"d1",
			"a1",
			"u1",
			"alice",
			false,
			text,
		);

	return {
		write,
		all: {
			createComment,
			updateComment,
			createDiscussion,
			updateDiscussion,
			addAnswer,
			updateAnswer,
		},
	};
}

type Path = keyof ReturnType<typeof paths>["all"];

const COMMENTS: Path[] = ["createComment", "updateComment"];
const DISCUSSIONS: Path[] = ["createDiscussion", "updateDiscussion"];
const ANSWERS: Path[] = ["addAnswer", "updateAnswer"];

const MARKER = "[Fonte: Obra Inventada, p. 3]";

const refused: [Path[], string, object, RegExp][] = [
	[
		COMMENTS,
		"1001 counted characters",
		{ text: "a".repeat(1001) + MARKER },
		/1000 caracteres/,
	],
	[COMMENTS, "a text that is not text", { text: 12 }, /text é obrigatório/],
	[COMMENTS, "21 categories", { tags: Array(21).fill("t") }, /categorias/i],
	[
		COMMENTS,
		"a 51 character category",
		{ tags: ["t".repeat(51)] },
		/categorias/i,
	],
	[
		COMMENTS,
		"categories that are not a list",
		{ tags: "devocional" },
		/categorias/i,
	],
	[
		COMMENTS,
		"a category that is not text",
		{ tags: [{ a: 1 }] },
		/categorias/i,
	],
	[
		DISCUSSIONS,
		"a 141 character title",
		{ title: "a".repeat(141) },
		/máximo 140/,
	],
	[
		DISCUSSIONS,
		"a 1001 character body",
		{ body: "a".repeat(1001) },
		/máximo 1000/,
	],
	[DISCUSSIONS, "a title that is not text", { title: ["a"] }, /obrigatórios/],
	[DISCUSSIONS, "a body that is not text", { body: { a: 1 } }, /obrigatórios/],
	[
		["createDiscussion"],
		"a book that is not text",
		{ bookAbbrev: 5 },
		/Livro inválido/,
	],
	[
		["createDiscussion"],
		"a 21 character book",
		{ bookAbbrev: "a".repeat(21) },
		/Livro inválido/,
	],
	[
		ANSWERS,
		"a 1001 character answer",
		{ text: "a".repeat(1001) },
		/máximo 1000/,
	],
	[ANSWERS, "an answer that is not text", { text: 12 }, /text é obrigatório/],
];

const accepted: [Path[], string, object][] = [
	[
		COMMENTS,
		"1000 characters plus a source",
		{ text: "a".repeat(1000) + MARKER },
	],
	[
		COMMENTS,
		"20 categories of 50 characters",
		{ tags: Array(20).fill("t".repeat(50)) },
	],
	[COMMENTS, "a one character comment", { text: "a" }],
	[
		DISCUSSIONS,
		"a title of 140 and a body of 1000",
		{ title: "a".repeat(140), body: "b".repeat(1000) },
	],
	[DISCUSSIONS, "a one character title and body", { title: "a", body: "b" }],
	[ANSWERS, "a 1000 character answer", { text: "a".repeat(1000) }],
	[ANSWERS, "a one character answer", { text: "a" }],
];

describe("the size limits of what is published", () => {
	it.each(
		refused.flatMap(([names, label, value, message]) =>
			names.map((name) => [name, label, value, message] as const),
		),
	)("%s refuses %s", async (name, _label, value, message) => {
		const { all, write } = paths();

		await expect(all[name](value as never)).rejects.toMatchObject({
			name: "ContentError",
			message: expect.stringMatching(message),
		});
		expect(write).not.toHaveBeenCalled();
	});

	it.each(
		accepted.flatMap(([names, label, value]) =>
			names.map((name) => [name, label, value] as const),
		),
	)("%s accepts %s", async (name, _label, value) => {
		const { all, write } = paths();

		await all[name](value as never);

		expect(write).toHaveBeenCalledTimes(1);
	});
});
