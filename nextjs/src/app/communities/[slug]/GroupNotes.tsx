"use client";

import { useRef } from "react";
import { Button } from "@/components/Button";
import { GroupNoteCard } from "./GroupNoteCard";
import type { useGroupNotes } from "./useGroupNotes";

export function GroupNotes({
	notes,
	participates,
}: {
	notes: ReturnType<typeof useGroupNotes>;
	participates: boolean;
}) {
	const searchRef = useRef<HTMLInputElement>(null);

	function clearSearch() {
		notes.setTyped("");
		searchRef.current?.focus();
	}

	return (
		<section
			data-testid="community-comments"
			data-tour="community-notes"
			aria-labelledby="group-notes-title"
			className="min-w-0"
		>
			<div className="flex flex-wrap items-center justify-between gap-3 mb-3">
				<h2
					id="group-notes-title"
					className="font-lora text-[17px] font-bold text-slate-800 dark:text-slate-100"
				>
					Notas do grupo
				</h2>
				<input
					ref={searchRef}
					type="search"
					value={notes.typed}
					onChange={(event) => notes.setTyped(event.target.value)}
					placeholder="Buscar nas notas..."
					aria-label="Buscar nas notas do grupo"
					data-testid="community-comments-search"
					className="w-full sm:w-[220px] px-3 py-2 rounded-lg text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand/30"
				/>
			</div>

			{notes.failed && (
				<div
					role="alert"
					data-testid="community-comments-search-failed"
					className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 px-3 py-2.5 text-sm text-amber-800 dark:text-amber-200"
				>
					<p className="min-w-0 break-words">
						Não foi possível buscar por “{notes.failed}”.
						{notes.items.length > 0 && " As notas abaixo são as de antes."}
					</p>
					<Button
						type="button"
						onClick={notes.retry}
						variant="warning-outline"
						size="sm"
						className="ml-auto min-h-9 sm:min-h-0 border transition"
					>
						Tentar de novo
					</Button>
				</div>
			)}

			{/* "Nothing found" would be about other words while a search failed. */}
			{notes.items.length === 0 && !notes.failed && (
				<div
					data-testid="community-comments-empty"
					className="text-center text-sm text-muted py-8"
				>
					<p className="break-words">
						{notes.searched &&
							`Nenhuma nota encontrada para “${notes.searched}”.`}
						{!notes.searched &&
							(participates
								? "Comente em qualquer versículo: o comentário aparece aqui e primeiro para quem lê com o grupo."
								: "Nenhum comentário ainda.")}
					</p>
					{notes.searched && (
						<Button
							type="button"
							onClick={clearSearch}
							variant="outline-faint"
							size="md"
							className="mt-3 border transition"
						>
							Limpar busca
						</Button>
					)}
				</div>
			)}
			{notes.items.length > 0 && (
				<ul className="flex flex-col gap-3">
					{notes.items.map((note) => (
						<GroupNoteCard key={note._id} note={note} />
					))}
				</ul>
			)}

			{notes.hasMore && (
				<div className="flex justify-center mt-4">
					<Button
						type="button"
						onClick={notes.loadMore}
						disabled={notes.loading}
						data-testid="community-comments-load-more"
						variant="secondary"
						size="md"
						className="border transition disabled:opacity-50"
					>
						{notes.loading ? "Carregando…" : "Carregar mais"}
					</Button>
				</div>
			)}
		</section>
	);
}
