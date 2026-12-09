"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { GroupMonogram } from "@/components/GroupMonogram";
import { GROUP_NOT_OFFICIAL } from "@/lib/group-copy";
import { lastCommentWhen } from "@/lib/group-note";
import type { PublicCommunity } from "@/lib/public-community";

export function GroupHeader({
	community,
	memberCount,
	commentsTotal,
	lastCommentAt,
	isCreator,
	creatorUsername,
	onShowPeople,
	children,
}: {
	community: PublicCommunity;
	memberCount: number;
	commentsTotal: number;
	lastCommentAt: string | null;
	isCreator: boolean;
	/** Sent only to who may see the people of the group. */
	creatorUsername: string | null;
	/** Present for who may see them: the number then leads to the list. */
	onShowPeople: (() => void) | null;
	/** What the viewer can do with the group. */
	children: ReactNode;
}) {
	const participants = (
		<>
			<span data-testid="community-member-count">{memberCount}</span>{" "}
			{memberCount === 1 ? "pessoa participa" : "pessoas participam"}
		</>
	);
	return (
		// A card where there is room for one; on a phone it is the page itself.
		<header
			data-tour="community-header"
			className="flex flex-col md:flex-row md:items-start gap-x-5 sm:bg-white sm:dark:bg-slate-900 sm:border sm:border-slate-200 sm:dark:border-slate-700 sm:rounded-xl sm:p-5"
		>
			<GroupMonogram slug={community.slug} name={community.name} size="lg" />
			<div className="flex-1 min-w-0">
				<h1
					data-testid="community-name"
					className="mt-2.5 md:mt-0 font-lora text-[22px] sm:text-[27px] leading-tight font-bold text-slate-800 dark:text-slate-100 break-words"
				>
					{community.name}
				</h1>
				{community.description && (
					<p className="mt-1 text-[15px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words">
						{community.description}
					</p>
				)}
				<div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted">
					{onShowPeople ? (
						<button
							type="button"
							onClick={onShowPeople}
							data-testid="open-members-modal"
							className="py-2 -my-2 underline underline-offset-2 hover:text-accent"
						>
							{participants}
						</button>
					) : (
						<span>{participants}</span>
					)}
					<span>
						{commentsTotal} {commentsTotal === 1 ? "comentário" : "comentários"}
					</span>
					{lastCommentAt && (
						// The words depend on the clock, which moves on in the browser.
						<span suppressHydrationWarning>
							Último {lastCommentWhen(lastCommentAt)}
						</span>
					)}
					{isCreator && (
						<span data-testid="community-creator-badge">Criado por você</span>
					)}
					{!isCreator && creatorUsername && (
						<span>
							Criado por{" "}
							<Link
								href={`/u/${creatorUsername}`}
								className="inline-block py-1.5 -my-1.5 text-accent hover:underline"
							>
								{creatorUsername}
							</Link>
						</span>
					)}
				</div>
				<p data-testid="group-not-official" className="mt-2 text-xs text-muted">
					{GROUP_NOT_OFFICIAL}
				</p>
			</div>
			{children}
		</header>
	);
}
