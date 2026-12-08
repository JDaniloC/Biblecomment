import { describe, it, expect } from "vitest";
import { canSeeMemberNames, isEmailVerified } from "./auth-guards";
import type { User } from "@/domain/entities/User";

function u(o: Partial<User> = {}): User {
	return { _id: "u1", email: "a@b.c", username: "a", password: "h", ...o };
}

describe("isEmailVerified", () => {
	it("returns false when emailVerifiedAt is absent", () => {
		expect(isEmailVerified(u())).toBe(false);
	});
	it("returns true when emailVerifiedAt is set", () => {
		expect(isEmailVerified(u({ emailVerifiedAt: new Date() }))).toBe(true);
	});
	it("returns false for null", () => {
		expect(isEmailVerified(null)).toBe(false);
	});
});

describe("canSeeMemberNames", () => {
	const reader = { moderator: false };
	const siteModerator = { moderator: true };

	it("is true for an approved member", () => {
		expect(canSeeMemberNames(reader, "approved")).toBe(true);
	});

	it.each(["pending", "none", null] as const)(
		"is false for a reader whose status is %s",
		(status) => {
			expect(canSeeMemberNames(reader, status)).toBe(false);
		},
	);

	it("is true for a site moderator who is not a member", () => {
		expect(canSeeMemberNames(siteModerator, null)).toBe(true);
	});

	it("is false when nobody is signed in", () => {
		expect(canSeeMemberNames(null, "approved")).toBe(false);
	});
});
