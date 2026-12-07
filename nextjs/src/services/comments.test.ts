import { describe, it, expect, vi, beforeEach } from "vitest";
import axios from "axios";
import { commentsService } from "./comments";
import type { Comment } from "@/domain/entities/Comment";

vi.mock("axios", () => ({
	default: {
		get: vi.fn(),
		post: vi.fn(),
		patch: vi.fn(),
		delete: vi.fn(),
	},
}));

vi.mock("@/app/actions/comments", () => ({
	toggleLikeAction: vi.fn(),
	reportCommentAction: vi.fn(),
	deleteCommentAction: vi.fn(),
	createCommentAction: vi.fn(),
	updateCommentAction: vi.fn(),
}));

const mockedAxios = vi.mocked(axios, true);
import {
	toggleLikeAction,
	reportCommentAction,
	deleteCommentAction,
	createCommentAction,
	updateCommentAction,
} from "@/app/actions/comments";

const mockedToggleLike = vi.mocked(toggleLikeAction);
const mockedReport = vi.mocked(reportCommentAction);
const mockedDelete = vi.mocked(deleteCommentAction);
const mockedCreate = vi.mocked(createCommentAction);
const mockedUpdate = vi.mocked(updateCommentAction);

function fakeComment(overrides: Partial<Comment> = {}): Comment {
	return {
		_id: "c1",
		verseId: "v1",
		username: "alice",
		onTitle: false,
		bookReference: "Gn 1:1",
		text: "hello",
		tags: [],
		...overrides,
	};
}

describe("commentsService", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("createForVerse", () => {
		it("delegates to createCommentAction with the slug + draft and returns the created comment", async () => {
			mockedCreate.mockResolvedValueOnce({
				ok: true,
				data: fakeComment({ text: "new" }),
			});

			const result = await commentsService.createForVerse("v1", {
				text: "new",
				tags: ["devocional"],
				onTitle: true,
			});

			expect(mockedCreate).toHaveBeenCalledWith("v1", {
				text: "new",
				tags: ["devocional"],
				onTitle: true,
			});
			expect(result.text).toBe("new");
		});

		it("defaults tags to [] when omitted", async () => {
			mockedCreate.mockResolvedValueOnce({ ok: true, data: fakeComment() });
			await commentsService.createForVerse("v1", { text: "x" });
			expect(mockedCreate).toHaveBeenCalledWith("v1", {
				text: "x",
				tags: [],
				onTitle: undefined,
			});
		});
	});

	describe("toggleLike", () => {
		it("delegates to toggleLikeAction and returns ToggleLikeResult", async () => {
			mockedToggleLike.mockResolvedValueOnce({
				ok: true,
				data: { commentId: "c1", likeCount: 1, likedByMe: true },
			});
			const result = await commentsService.toggleLike("c1");
			expect(mockedToggleLike).toHaveBeenCalledWith("c1");
			expect(result).toEqual({
				commentId: "c1",
				likeCount: 1,
				likedByMe: true,
			});
		});
	});

	describe("report", () => {
		it("delegates to reportCommentAction and returns ReportCommentResult", async () => {
			mockedReport.mockResolvedValueOnce({
				ok: true,
				data: { commentId: "c1", reportCount: 1, reportedByMe: true },
			});
			const result = await commentsService.report("c1");
			expect(mockedReport).toHaveBeenCalledWith("c1");
			expect(result).toEqual({
				commentId: "c1",
				reportCount: 1,
				reportedByMe: true,
			});
		});
	});

	describe("update", () => {
		it("delegates to updateCommentAction with text and tags", async () => {
			mockedUpdate.mockResolvedValueOnce({
				ok: true,
				data: fakeComment({ text: "edited" }),
			});
			const result = await commentsService.update("c1", {
				text: "edited",
				tags: ["pessoal"],
			});
			expect(mockedUpdate).toHaveBeenCalledWith("c1", {
				text: "edited",
				tags: ["pessoal"],
			});
			expect(result.text).toBe("edited");
		});
	});

	describe("delete", () => {
		it("delegates to deleteCommentAction", async () => {
			mockedDelete.mockResolvedValueOnce({ ok: true, data: { deleted: true } });
			await commentsService.delete("c1");
			expect(mockedDelete).toHaveBeenCalledWith("c1");
		});
	});

	describe("getForChapter", () => {
		it("GETs /api/comments/chapter/:abbrev/:chapter and returns title + prioritized + others", async () => {
			mockedAxios.get.mockResolvedValueOnce({
				data: {
					titleComments: [fakeComment({ onTitle: true })],
					prioritized: [fakeComment({ username: "alice" })],
					others: [fakeComment({ username: "bob" })],
				},
			});
			const result = await commentsService.getForChapter("gn", 1);
			expect(mockedAxios.get).toHaveBeenCalledWith(
				"/api/comments/chapter/gn/1",
			);
			expect(result.titleComments).toHaveLength(1);
			expect(result.prioritized).toHaveLength(1);
			expect(result.others).toHaveLength(1);
		});

		it("passes ?community= when an active community is provided", async () => {
			mockedAxios.get.mockResolvedValueOnce({
				data: { titleComments: [], prioritized: [], others: [] },
			});
			await commentsService.getForChapter("gn", 1, "reformados");
			expect(mockedAxios.get).toHaveBeenCalledWith(
				"/api/comments/chapter/gn/1?community=reformados",
			);
		});
	});

	describe("getForVerse", () => {
		it("GETs /api/comments/chapter/:abbrev/:chapter/:verse", async () => {
			mockedAxios.get.mockResolvedValueOnce({
				data: { titleComments: [], prioritized: [], others: [] },
			});
			await commentsService.getForVerse("gn", 1, 1);
			expect(mockedAxios.get).toHaveBeenCalledWith(
				"/api/comments/chapter/gn/1/1",
			);
		});
	});

	describe("getCitations", () => {
		it("GETs /api/comments/citing/:abbrev/:chapter/:verse and returns the list", async () => {
			const citation = { commentId: "c1" };
			mockedAxios.get.mockResolvedValueOnce({
				data: { citations: [citation] },
			});

			expect(await commentsService.getCitations("gn", 1, 2)).toEqual([
				citation,
			]);
			expect(mockedAxios.get).toHaveBeenCalledWith(
				"/api/comments/citing/gn/1/2",
			);
		});

		it("is empty for an answer that is not the expected one", async () => {
			mockedAxios.get.mockResolvedValueOnce({ data: "<html></html>" });

			expect(await commentsService.getCitations("gn", 1, 2)).toEqual([]);
		});
	});
});
