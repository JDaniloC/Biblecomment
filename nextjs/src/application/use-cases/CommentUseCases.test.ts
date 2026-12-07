import { describe, it, expect, vi } from "vitest";
import {
	DeleteCommentUseCase,
	CreateCommentUseCase,
	ListCommunityCommentsUseCase,
	UpdateCommentUseCase,
} from "./CommentUseCases";
import {
	COMMENT_MAX_LENGTH,
	COMMENT_TOO_LONG_MESSAGE,
} from "@/lib/comment-sources";
import type { ICommentRepository } from "@/domain/repositories/ICommentRepository";
import type { IVerseRepository } from "@/domain/repositories/IVerseRepository";
import type { ICommunityRepository } from "@/domain/repositories/ICommunityRepository";
import type { ICommunityMembershipRepository } from "@/domain/repositories/ICommunityMembershipRepository";
import type { IUserRepository } from "@/domain/repositories/IUserRepository";
import type { User } from "@/domain/entities/User";
import type { Comment } from "@/domain/entities/Comment";

function fakeComment(overrides: Partial<Comment> = {}): Comment {
	return {
		_id: "c1",
		verseId: "v1",
		username: "alice",
		onTitle: false,
		bookReference: "Gn 1",
		text: "comment",
		tags: [],
		...overrides,
	};
}

describe("DeleteCommentUseCase", () => {
	it("allows the owner to delete their own comment", async () => {
		const findById = vi
			.fn()
			.mockResolvedValue(fakeComment({ username: "alice" }));
		const del = vi.fn(() => Promise.resolve());
		const repo = { findById, delete: del } as unknown as ICommentRepository;
		const useCase = new DeleteCommentUseCase(repo);

		await useCase.execute("c1", "alice", false);

		expect(del).toHaveBeenCalledWith("c1");
	});

	it("allows a moderator to delete anyone's comment", async () => {
		const findById = vi
			.fn()
			.mockResolvedValue(fakeComment({ username: "alice" }));
		const del = vi.fn(() => Promise.resolve());
		const repo = { findById, delete: del } as unknown as ICommentRepository;
		const useCase = new DeleteCommentUseCase(repo);

		await useCase.execute("c1", "mod", true);

		expect(del).toHaveBeenCalledWith("c1");
	});

	it("rejects non-owner non-moderator", async () => {
		const findById = vi
			.fn()
			.mockResolvedValue(fakeComment({ username: "alice" }));
		const del = vi.fn();
		const repo = { findById, delete: del } as unknown as ICommentRepository;
		const useCase = new DeleteCommentUseCase(repo);

		await expect(useCase.execute("c1", "attacker", false)).rejects.toThrow(
			"Unauthorized",
		);
		expect(del).not.toHaveBeenCalled();
	});

	it("cascades likes + reports cleanup when those repos are passed", async () => {
		const findById = vi.fn().mockResolvedValue(fakeComment());
		const del = vi.fn(() => Promise.resolve());
		const repo = { findById, delete: del } as unknown as ICommentRepository;
		const likeCascade = vi.fn().mockResolvedValue(0);
		const reportCascade = vi.fn().mockResolvedValue(0);
		const useCase = new DeleteCommentUseCase(
			repo,
			{ deleteAllByComment: likeCascade } as never,
			{ deleteAllByComment: reportCascade } as never,
		);

		await useCase.execute("c1", "alice", false);

		expect(del).toHaveBeenCalledWith("c1");
		expect(likeCascade).toHaveBeenCalledWith("c1");
		expect(reportCascade).toHaveBeenCalledWith("c1");
	});
});

describe("ListCommunityCommentsUseCase (plan_community: by approved members)", () => {
	// Helper: minimal community membership + comment repo fakes.
	const mkRepos = (overrides: {
		community?: { _id: string; slug: string } | null;
		approvedUserIds?: string[];
		users?: Array<{ _id: string; username: string }>;
		commentsResult?: { items: Comment[]; total: number };
	}) => {
		const community =
			overrides.community === undefined
				? { _id: "comm1", slug: "reformados" }
				: overrides.community;
		const findByUsernamesPaginated = vi
			.fn()
			.mockResolvedValue(overrides.commentsResult ?? { items: [], total: 0 });
		return {
			commentRepo: {
				findByUsernamesPaginated,
			} as unknown as ICommentRepository,
			communityRepo: {
				findBySlug: vi.fn().mockResolvedValue(community),
			} as unknown as ICommunityRepository,
			membershipRepo: {
				approvedUserIds: vi
					.fn()
					.mockResolvedValue(overrides.approvedUserIds ?? []),
			} as unknown as ICommunityMembershipRepository,
			userRepo: {
				findManyByIds: vi.fn().mockResolvedValue(overrides.users ?? []),
			} as unknown as IUserRepository,
			findByUsernamesPaginated,
		};
	};

	it("resolves community → approved userIds → usernames → comments", async () => {
		const {
			commentRepo,
			communityRepo,
			membershipRepo,
			userRepo,
			findByUsernamesPaginated,
		} = mkRepos({
			approvedUserIds: ["u1", "u2"],
			users: [
				{ _id: "u1", username: "alice" },
				{ _id: "u2", username: "bob" },
			],
			commentsResult: {
				items: [fakeComment({ _id: "c1", username: "alice" })],
				total: 1,
			},
		});

		const uc = new ListCommunityCommentsUseCase(
			commentRepo,
			communityRepo,
			membershipRepo,
			userRepo,
		);
		const result = await uc.execute("reformados", 1, 20);

		expect(findByUsernamesPaginated).toHaveBeenCalledWith(
			["alice", "bob"],
			1,
			20,
			// skipcq: JS-W1042 - the call passes a fourth argument, and it is checked
			undefined,
		);
		expect(result.total).toBe(1);
		expect(result.items[0]?.username).toBe("alice");
	});

	it("returns empty for unknown slug — no membership/user/comment queries", async () => {
		const {
			commentRepo,
			communityRepo,
			membershipRepo,
			userRepo,
			findByUsernamesPaginated,
		} = mkRepos({ community: null });

		const uc = new ListCommunityCommentsUseCase(
			commentRepo,
			communityRepo,
			membershipRepo,
			userRepo,
		);
		const result = await uc.execute("ghost", 1, 20);

		expect(result).toEqual({ items: [], total: 0 });
		expect(membershipRepo.approvedUserIds).not.toHaveBeenCalled();
		expect(findByUsernamesPaginated).not.toHaveBeenCalled();
	});

	it("returns empty when community has no approved members", async () => {
		const {
			commentRepo,
			communityRepo,
			membershipRepo,
			userRepo,
			findByUsernamesPaginated,
		} = mkRepos({ approvedUserIds: [] });

		const uc = new ListCommunityCommentsUseCase(
			commentRepo,
			communityRepo,
			membershipRepo,
			userRepo,
		);
		const result = await uc.execute("reformados", 1, 20);

		expect(result).toEqual({ items: [], total: 0 });
		expect(findByUsernamesPaginated).not.toHaveBeenCalled();
	});
});

function fakeUser(overrides: Partial<User> = {}): User {
	return {
		_id: "u1",
		email: "stranger@example.com",
		username: "stranger",
		password: "hashed",
		emailVerifiedAt: new Date(),
		...overrides,
	};
}

function makeVerseRepo() {
	return {
		findById: vi.fn().mockResolvedValue({
			_id: "v1",
			abbrev: "gn",
			chapter: 1,
			verseNumber: 1,
			reference: "Gn 1:1",
		}),
	} as unknown as IVerseRepository;
}

describe("CreateCommentUseCase (plan_community: no community gate)", () => {
	it("a non-member can comment and no communitySlug is written", async () => {
		const create = vi.fn((input: Partial<Comment>) =>
			Promise.resolve(fakeComment({ ...input, _id: "new" })),
		);
		const commentRepo = { create } as unknown as ICommentRepository;
		const verseRepo = makeVerseRepo();
		const userRepo = {
			findByUsername: vi.fn().mockResolvedValue(fakeUser()),
		} as unknown as IUserRepository;

		const uc = new CreateCommentUseCase(commentRepo, verseRepo, userRepo);
		const created = await uc.execute({
			verseId: "v1",
			username: "stranger",
			text: "olá",
			tags: [],
		});

		const arg = create.mock.calls[0][0] as Partial<Comment>;
		expect(arg.communitySlug).toBeUndefined();
		expect(created.communitySlug).toBeUndefined();
		expect(arg.username).toBe("stranger");
	});

	it("rejects when user is unverified and does not call commentRepo.create", async () => {
		const create = vi.fn();
		const commentRepo = { create } as unknown as ICommentRepository;
		const verseRepo = makeVerseRepo();
		const userRepo = {
			findByUsername: vi
				.fn()
				.mockResolvedValue(fakeUser({ emailVerifiedAt: undefined })),
		} as unknown as IUserRepository;

		const uc = new CreateCommentUseCase(commentRepo, verseRepo, userRepo);

		await expect(
			uc.execute({
				verseId: "v1",
				username: "stranger",
				text: "olá",
				tags: [],
			}),
		).rejects.toThrow(/verifique|email_not_verified/i);

		expect(create).not.toHaveBeenCalled();
	});

	it.each([
		[
			"being deleted",
			{
				deletion: {
					requestedAt: new Date(),
					communityIds: [],
					discussionIds: [],
				},
			},
		],
		["disabled", { disabledAt: new Date() }],
	])("rejects a verified account that is %s", async (_label, state) => {
		const create = vi.fn();
		const uc = new CreateCommentUseCase(
			{ create } as unknown as ICommentRepository,
			makeVerseRepo(),
			{
				findByUsername: vi.fn().mockResolvedValue(fakeUser(state)),
			} as unknown as IUserRepository,
		);

		await expect(
			uc.execute({
				verseId: "v1",
				username: "stranger",
				text: "olá",
				tags: [],
			}),
		).rejects.toThrow("Unauthorized");
		expect(create).not.toHaveBeenCalled();
	});
});

describe("The comment limit does not count sources", () => {
	const MARKER = "[Fonte: Obra Inventada, p. 3]";
	const FULL = "a".repeat(COMMENT_MAX_LENGTH) + MARKER;
	const OVER = "a".repeat(COMMENT_MAX_LENGTH + 1) + MARKER;

	const verified = {
		findByUsername: vi.fn().mockResolvedValue(fakeUser()),
	} as unknown as IUserRepository;

	const input = (text: string) => ({
		verseId: "v1",
		username: "stranger",
		text,
		tags: [],
	});

	it("creates a comment of 1000 characters plus a source", async () => {
		const create = vi.fn().mockResolvedValue(fakeComment({ text: FULL }));
		const uc = new CreateCommentUseCase(
			{ create } as unknown as ICommentRepository,
			makeVerseRepo(),
			verified,
		);

		await uc.execute(input(FULL));

		expect(create).toHaveBeenCalledWith(
			expect.objectContaining({ text: FULL }),
		);
	});

	it("refuses to create one of 1001 counted characters", async () => {
		const create = vi.fn();
		const uc = new CreateCommentUseCase(
			{ create } as unknown as ICommentRepository,
			makeVerseRepo(),
			verified,
		);

		await expect(uc.execute(input(OVER))).rejects.toThrow(
			COMMENT_TOO_LONG_MESSAGE,
		);
		expect(create).not.toHaveBeenCalled();
	});

	const updating = () => {
		const update = vi.fn().mockResolvedValue(fakeComment());
		const uc = new UpdateCommentUseCase(
			{
				findById: vi.fn().mockResolvedValue(fakeComment({ username: "alice" })),
				update,
			} as unknown as ICommentRepository,
			verified,
		);
		return { uc, update };
	};

	it("updates to 1000 characters plus a source, and no further", async () => {
		const { uc, update } = updating();

		await uc.execute("c1", "alice", FULL, []);
		await expect(uc.execute("c1", "alice", OVER, [])).rejects.toThrow(
			COMMENT_TOO_LONG_MESSAGE,
		);

		expect(update).toHaveBeenCalledTimes(1);
	});

	it("tells a stranger they may not edit, whatever the length", async () => {
		const { uc, update } = updating();

		await expect(uc.execute("c1", "attacker", OVER, [])).rejects.toThrow(
			"Unauthorized",
		);
		expect(update).not.toHaveBeenCalled();
	});
});

describe("Editing a verified comment", () => {
	const READ = "Texto lido por quem verificou.\nSegunda linha.";

	const sealed = {
		verified: true,
		verifiedBy: "mod",
		verifiedAt: new Date("2026-11-01"),
	};
	const unsealed = {
		verified: false,
		verifiedBy: undefined,
		verifiedAt: undefined,
	};

	/** One stored comment, changed the way the Mongo repository changes it. */
	function store(overrides: Partial<Comment> = {}) {
		let stored = fakeComment({
			username: "alice",
			text: READ,
			tags: ["devocional"],
			verified: true,
			verifiedBy: "mod",
			verifiedAt: new Date("2026-11-01"),
			...overrides,
		});
		const repo = {
			findById: () => Promise.resolve(stored),
			update: (
				_id: string,
				data: Partial<Comment>,
				opts?: { dropVerification?: boolean },
			) => {
				stored = {
					...stored,
					...data,
					...(opts?.dropVerification ? unsealed : {}),
				};
				return Promise.resolve(stored);
			},
		} as unknown as ICommentRepository;
		return { repo, stored: () => stored };
	}

	const edit = async (
		text: string,
		tags: string[],
		editor: Partial<User> = {},
		overrides: Partial<Comment> = {},
	) => {
		const { repo, stored } = store(overrides);
		const users = {
			findByUsername: () =>
				Promise.resolve(fakeUser({ username: "alice", ...editor })),
		} as unknown as IUserRepository;
		const result = await new UpdateCommentUseCase(repo, users).execute(
			"c1",
			"alice",
			text,
			tags,
		);
		return { result, stored: stored() };
	};

	it("drops the seal when the author changes the text", async () => {
		const { result, stored } = await edit("Outro texto.", ["devocional"]);

		expect(result).toMatchObject({ ...unsealed, text: "Outro texto." });
		expect(stored).toMatchObject(unsealed);
	});

	it("keeps the seal when only the categories change", async () => {
		const { result } = await edit(READ, ["exegese"]);

		expect(result).toMatchObject({ ...sealed, tags: ["exegese"] });
	});

	// A text box hands back "\n" for every line break.
	it("keeps the seal when only line endings or outer spaces differ", async () => {
		const { result } = await edit(
			READ,
			["exegese"],
			{},
			{
				text: `${READ.replace("\n", "\r\n")}  \n`,
			},
		);

		expect(result).toMatchObject(sealed);
	});

	it("keeps the seal when a moderator edits", async () => {
		const { result } = await edit("Outro texto.", [], { moderator: true });

		expect(result).toMatchObject(sealed);
	});

	it("does not count a disabled account as a moderator", async () => {
		const { result } = await edit("Outro texto.", [], {
			moderator: true,
			disabledAt: new Date(),
		});

		expect(result).toMatchObject(unsealed);
	});
});
