import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { communityService } from "./communities";

function jsonResponse(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

const fetchMock = vi.fn();

beforeEach(() => {
	fetchMock.mockReset();
	vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("communityService.requestJoin", () => {
	it("resolves with where the person stands", async () => {
		fetchMock.mockResolvedValueOnce(jsonResponse(200, { status: "approved" }));
		await expect(communityService.requestJoin("grace")).resolves.toEqual({
			status: "approved",
		});
	});

	it("keeps the status and the server's words when it is refused", async () => {
		const error = "Verifique seu e-mail para participar.";
		fetchMock.mockResolvedValueOnce(jsonResponse(403, { error }));

		await expect(communityService.requestJoin("grace")).rejects.toMatchObject({
			message: error,
			response: { status: 403 },
		});
	});
});

describe("communityService.update", () => {
	const details = { name: "Graça", description: "Leitura de domingo." };

	it("sends the new name and description, and yields the group", async () => {
		const community = { slug: "grace", ...details };
		fetchMock.mockResolvedValueOnce(jsonResponse(200, { community }));

		await expect(communityService.update("grace", details)).resolves.toEqual(
			community,
		);
		expect(fetchMock).toHaveBeenCalledWith("/api/communities/grace", {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(details),
		});
	});

	it("keeps the status when it is refused", async () => {
		fetchMock.mockResolvedValueOnce(jsonResponse(403, { error: "Forbidden" }));

		await expect(
			communityService.update("grace", details),
		).rejects.toMatchObject({ response: { status: 403 } });
	});
});

describe("communityService.removeMember", () => {
	it("takes that person out of the group", async () => {
		fetchMock.mockResolvedValueOnce(jsonResponse(200, { ok: true }));

		await communityService.removeMember("grace", "u1");

		expect(fetchMock).toHaveBeenCalledWith(
			"/api/communities/grace/members/u1",
			{
				method: "DELETE",
			},
		);
	});

	it("keeps the status for someone who is no longer in", async () => {
		fetchMock.mockResolvedValueOnce(jsonResponse(404, { error: "Not found" }));

		await expect(
			communityService.removeMember("grace", "u1"),
		).rejects.toMatchObject({ response: { status: 404 } });
	});
});

describe("communityService.setModerator", () => {
	it("keeps the status for someone who is no longer in", async () => {
		fetchMock.mockResolvedValueOnce(jsonResponse(404, { error: "Not found" }));

		await expect(
			communityService.setModerator("grace", "u1", true),
		).rejects.toMatchObject({ response: { status: 404 } });
	});
});

describe("communityService.approve / reject error status", () => {
	it("reject exposes response.status 404 for a request that is no longer pending", async () => {
		fetchMock.mockResolvedValueOnce(jsonResponse(404, { error: "Not found" }));
		const err = await communityService.reject("grace", "u1").catch((e) => e);
		expect(err).toBeInstanceOf(Error);
		expect(err.message).toBe("Not found");
		expect(err.response).toEqual({ status: 404 });
		expect(fetchMock).toHaveBeenCalledWith(
			"/api/communities/grace/requests/u1",
			{
				method: "DELETE",
			},
		);
	});

	it("approve exposes response.status 404 when the requester's account is gone", async () => {
		fetchMock.mockResolvedValueOnce(jsonResponse(404, { error: "Not found" }));
		const err = await communityService.approve("grace", "u1").catch((e) => e);
		expect(err).toBeInstanceOf(Error);
		expect(err.response).toEqual({ status: 404 });
	});

	it("keeps the non-404 status (and HTTP fallback message) for other failures", async () => {
		fetchMock.mockResolvedValueOnce(new Response("oops", { status: 500 }));
		const err = await communityService.reject("grace", "u1").catch((e) => e);
		expect(err.message).toBe("HTTP 500");
		expect(err.response).toEqual({ status: 500 });
	});

	it("approve still resolves with `changed` on success", async () => {
		fetchMock.mockResolvedValueOnce(
			jsonResponse(200, { ok: true, changed: false }),
		);
		await expect(communityService.approve("grace", "u1")).resolves.toEqual({
			changed: false,
		});
	});
});
