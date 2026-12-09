"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { Button } from "@/components/Button";
import { PersonName, roleLabel } from "./PersonName";
import type { Person } from "./usePeople";

/** Shown before the whole list is asked for. */
const FIRST = 4;

export function GroupPeople({
	people,
	loading,
	failed,
	sectionRef,
}: {
	people: Person[];
	loading: boolean;
	failed: boolean;
	sectionRef: RefObject<HTMLElement | null>;
}) {
	const [all, setAll] = useState(false);
	const shown = all ? people : people.slice(0, FIRST);
	const listRef = useRef<HTMLUListElement>(null);

	// The button goes away, so the keyboard moves to the first name it brought.
	useEffect(() => {
		if (!all) return;
		listRef.current?.querySelectorAll("li")[FIRST]?.querySelector("a")?.focus();
	}, [all]);
	return (
		<section
			ref={sectionRef}
			tabIndex={-1}
			data-testid="community-members"
			aria-labelledby="group-people-title"
			className="scroll-mt-20 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 md:p-5"
		>
			<h2
				id="group-people-title"
				className="font-lora text-[15px] font-bold text-slate-800 dark:text-slate-100 mb-2.5"
			>
				Pessoas
			</h2>
			{loading ? (
				<p
					data-testid="community-members-loading"
					className="text-sm text-muted"
				>
					Carregando…
				</p>
			) : (
				<ul ref={listRef} className="flex flex-col gap-2 text-[13px]">
					{shown.map((person) => (
						<li
							key={person.userId}
							data-testid={`community-member-${person.userId}`}
							className="flex items-center justify-between gap-2.5"
						>
							<PersonName
								username={person.username}
								verified={person.emailVerified}
							/>
							<span className="shrink-0 text-xs text-muted">
								{roleLabel(person)}
							</span>
						</li>
					))}
				</ul>
			)}
			{!loading && failed && people.length === 0 && (
				<p className="text-sm text-muted">Não foi possível carregar a lista.</p>
			)}
			{!all && people.length > FIRST && (
				<Button
					type="button"
					onClick={() => setAll(true)}
					variant="outline-faint"
					size="md"
					className="mt-3 w-full border transition"
				>
					Ver as {people.length} pessoas
				</Button>
			)}
		</section>
	);
}
