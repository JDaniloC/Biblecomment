"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Button, buttonClass } from "@/components/Button";
import { GroupMonogram } from "@/components/GroupMonogram";
import { lastCommentWhen } from "@/lib/group-note";
import type { ListedCommunity } from "@/lib/public-community";

/** What the viewer has going with a group, said next to its name. */
export type RowState = "reading" | "pending" | null;

const STATES = {
	reading: {
		label: "Lendo com este grupo",
		className: "bg-brand-soft text-accent",
	},
	pending: {
		label: "Pedido enviado",
		className:
			"bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200",
	},
} as const;

const ACTION = "relative flex w-full justify-center border transition";

export function GroupRow({
	group,
	state,
	onRead,
	busy,
	takeFocus,
	onFocused,
}: {
	group: ListedCommunity;
	state: RowState;
	/** Offered where the group can be started from here; else it is opened. */
	onRead: ((byKeyboard: boolean) => void) | null;
	busy: boolean;
	/** Started from the keyboard, which stays with the group as it moves. */
	takeFocus: boolean;
	onFocused: () => void;
}) {
	const href = `/communities/${group.slug}`;
	const nameRef = useRef<HTMLAnchorElement>(null);
	useEffect(() => {
		if (!takeFocus) return;
		nameRef.current?.focus();
		onFocused();
	}, [takeFocus, onFocused]);
	return (
		<li
			data-testid={`community-card-${group.slug}`}
			className="relative flex items-start sm:items-center gap-3 sm:gap-4 p-3 sm:px-5 sm:py-4 first:rounded-t-xl last:rounded-b-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
		>
			<GroupMonogram slug={group.slug} name={group.name} size="md" />
			<div className="flex-1 min-w-0">
				<div className="flex flex-col items-start sm:flex-row sm:flex-wrap sm:items-center gap-x-2.5 gap-y-1">
					{/* Breaks anywhere, so that no name can widen the row. */}
					<h3 className="text-[14.5px] sm:text-base font-bold leading-snug wrap-anywhere text-slate-800 dark:text-slate-100">
						{/* Stretched over the row, so that all of it opens the group. */}
						<Link
							ref={nameRef}
							href={href}
							className="after:absolute after:inset-0"
						>
							{group.name}
						</Link>
					</h3>
					{state && (
						<span
							data-testid="group-state"
							className={`text-[11.5px] font-semibold rounded-full px-2.5 py-0.5 ${STATES[state].className}`}
						>
							{STATES[state].label}
						</span>
					)}
				</div>
				{group.description && (
					<p className="mt-0.5 text-[13px] sm:text-[13.5px] text-slate-600 dark:text-slate-300 line-clamp-3 sm:line-clamp-2 break-words">
						{group.description}
					</p>
				)}
				<p className="mt-1.5 flex flex-wrap gap-x-5 text-[13px] text-muted">
					<span>
						{group.memberCount} {group.memberCount === 1 ? "pessoa" : "pessoas"}
					</span>
					{/* The words depend on the clock, which has moved on in the browser. */}
					<span suppressHydrationWarning>
						{group.lastCommentAt
							? `Último comentário ${lastCommentWhen(group.lastCommentAt)}`
							: "Ainda sem comentários"}
					</span>
				</p>
			</div>
			{/* A phone has no room for it: there the row is the way in. */}
			<div className="hidden sm:block w-[170px] shrink-0">
				{onRead ? (
					<Button
						type="button"
						data-testid="row-read-with-group"
						aria-label={`Ler com este grupo: ${group.name}`}
						// A click with no count came from the keyboard.
						onClick={(event) => onRead(event.detail === 0)}
						disabled={busy}
						variant="primary"
						size="md"
						className={`${ACTION} disabled:opacity-60`}
					>
						Ler com este grupo
					</Button>
				) : (
					<Link
						href={href}
						data-testid="row-open-group"
						aria-label={`Abrir ${group.name}`}
						className={buttonClass({
							variant: "outline-faint",
							size: "md",
							className: ACTION,
						})}
					>
						Abrir
					</Link>
				)}
			</div>
		</li>
	);
}
