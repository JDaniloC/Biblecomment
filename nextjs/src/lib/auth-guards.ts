import type { User } from "@/domain/entities/User";

export function isEmailVerified(user: User | null | undefined): boolean {
	return Boolean(user?.emailVerifiedAt);
}

/**
 * False for accounts a moderator disabled or whose deletion is in progress.
 * Write paths check it as well as the session: a session can outlive the
 * account by up to the revalidation cache TTL (lib/session-revalidation.ts),
 * and anything written under a deleting account would escape its cascade.
 */
export function isActiveAccount(user: User | null | undefined): boolean {
	if (!user) return false;
	return !user.disabledAt && !user.deletion;
}

/**
 * Who may see who participates in a community, and who created it: its
 * approved members (moderators and creator included) and site moderators.
 * Everyone else gets counts. `viewer` is the session's user, null when signed
 * out; `status` is that user's membership of the community.
 */
export function canSeeMemberNames(
	viewer: { moderator?: boolean } | null,
	status: "approved" | "pending" | "none" | null,
): boolean {
	if (!viewer) return false;
	return status === "approved" || viewer.moderator === true;
}

export class EmailNotVerifiedError extends Error {
	readonly code = "EMAIL_NOT_VERIFIED" as const;
	constructor(message = "Verifique seu e-mail para participar.") {
		super(message);
		this.name = "EmailNotVerifiedError";
	}
}
