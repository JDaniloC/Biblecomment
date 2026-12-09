// No "use client": server pages may render this too.
import { groupColor, groupInitials } from "@/lib/group-badge";

const SIZES = {
	/** A row of the list. */
	md: "w-11 h-11 rounded-xl text-base",
	/** The header of the group's page. */
	lg: "w-[60px] h-[60px] rounded-2xl text-[21px]",
} as const;

/** The group's mark. Decorative: the name is always written beside it. */
export function GroupMonogram({
	slug,
	name,
	size,
}: {
	slug: string;
	name: string;
	size: keyof typeof SIZES;
}) {
	return (
		<span
			aria-hidden="true"
			data-testid="group-monogram"
			className={`inline-grid place-items-center shrink-0 font-lora font-bold text-white select-none ${SIZES[size]}`}
			style={{ backgroundColor: groupColor(slug) }}
		>
			{groupInitials(name)}
		</span>
	);
}
