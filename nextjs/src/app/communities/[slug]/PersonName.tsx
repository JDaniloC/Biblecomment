// No "use client": server pages may render this too.
import Link from "next/link";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { groupColor } from "@/lib/group-badge";

/** A person in a list of the group: their initials, name and seal. */
export function PersonName({
	username,
	verified,
}: {
	username: string | null;
	verified?: boolean;
}) {
	return (
		<span className="flex items-center gap-2.5 min-w-0">
			<span
				aria-hidden="true"
				className="inline-grid place-items-center shrink-0 w-7 h-7 rounded-full text-[11px] font-bold text-white select-none"
				style={{ backgroundColor: groupColor(username ?? "") }}
			>
				{(username ?? "?").slice(0, 2).toUpperCase()}
			</span>
			<span className="flex items-center gap-1 min-w-0">
				{username ? (
					<Link
						href={`/u/${username}`}
						className="truncate py-1 -my-1 text-slate-700 dark:text-slate-200 hover:text-accent"
					>
						{username}
					</Link>
				) : (
					<span className="text-muted">(usuário removido)</span>
				)}
				<VerifiedBadge verified={verified} size="xs" />
			</span>
		</span>
	);
}

/** What a person does in the group beyond taking part, if anything. */
export function roleLabel({
	isCreator,
	role,
}: {
	isCreator: boolean;
	role: "member" | "moderator";
}): string | null {
	if (isCreator) return "lidera";
	return role === "moderator" ? "ajuda a liderar" : null;
}
