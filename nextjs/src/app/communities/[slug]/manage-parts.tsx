"use client";

import { useState, type ReactNode } from "react";
import type { ManageSection } from "@/lib/group-manage";
import { sectionId } from "./useManage";

const CARD =
	"scroll-mt-32 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 md:p-5";
const TITLE =
	"font-lora text-[15px] font-bold text-slate-800 dark:text-slate-100 mb-2.5";
export const ROW =
	"flex flex-wrap items-center justify-between gap-3 py-3 text-[13px] border-b border-slate-100 dark:border-slate-800 last:border-0";
/** Taller on a phone, where a finger presses them. */
export const SMALL = "min-h-9 sm:min-h-0 disabled:opacity-60";
const FILTER =
	"w-full mb-1 px-3 py-2 rounded-lg text-sm border border-slate-200 dark:border-slate-700 bg-transparent text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand/30";

/** One section of "Gerenciar", which a link can lead to. */
export function ManageCard({
	section,
	testId,
	title,
	children,
}: {
	section: ManageSection;
	testId: string;
	title: string;
	children: ReactNode;
}) {
	const id = sectionId(section);
	return (
		<section
			id={id}
			tabIndex={-1}
			data-testid={testId}
			aria-labelledby={`${id}-title`}
			className={CARD}
		>
			<h3 id={`${id}-title`} className={TITLE}>
				{title}
			</h3>
			{children}
		</section>
	);
}

/** A short list narrowed by the username typed above it. */
export function FilteredList<Row extends { username: string | null }>({
	rows,
	label,
	testId,
	empty,
	children,
}: {
	rows: Row[];
	label: string;
	testId: string;
	empty: string;
	children: (row: Row) => ReactNode;
}) {
	const [typed, setTyped] = useState("");
	const wanted = typed.trim().toLowerCase();
	const shown = rows.filter((row) =>
		(row.username ?? "").toLowerCase().includes(wanted),
	);
	if (rows.length === 0) {
		return <p className="text-sm text-muted py-2">{empty}</p>;
	}
	return (
		<>
			<input
				type="search"
				value={typed}
				onChange={(event) => setTyped(event.target.value)}
				placeholder="Filtrar por usuário..."
				aria-label={label}
				data-testid={testId}
				className={FILTER}
			/>
			{shown.length === 0 ? (
				<p className="text-sm text-muted py-2">
					Nenhum usuário casa com o filtro.
				</p>
			) : (
				<ul>{shown.map(children)}</ul>
			)}
		</>
	);
}
