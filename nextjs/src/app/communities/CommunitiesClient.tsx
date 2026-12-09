"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { useNotification } from "@/contexts/NotificationContext";
import { useActiveCommunity } from "@/lib/hooks/useCommunityFilter";
import { PageTutorial } from "@/components/Tutorial/PageTutorial";
import {
	COMMUNITIES_TUTORIAL,
	COMMUNITIES_TUTORIAL_NAME,
} from "@/lib/tutorial-config";
import type { ListedCommunity, MyListedGroup } from "@/lib/public-community";
import { Button, buttonClass } from "@/components/Button";
import { followAndRead, READ_FAILURE } from "./[slug]/useReadWithGroup";
import { GroupRow, type RowState } from "./GroupRow";
import { useGroupSearch } from "./useGroupSearch";
import { useRestoredCopy } from "./useRestoredCopy";

interface ViewerSession {
	name: string;
	username: string;
	email?: string | null;
	moderator?: boolean;
}

interface Props {
	initialItems: ListedCommunity[];
	initialTotal: number;
	/** Followed or asked to join; empty for a visitor. */
	myGroups: MyListedGroup[];
	viewer: ViewerSession | null;
	tutorialAlreadyCompleted?: boolean;
	/** When the server made this copy of the page. */
	madeAt: number;
}

const HEADING =
	"mt-5 mb-2 font-lora text-base font-bold text-slate-800 dark:text-slate-100";
const ROWS =
	"bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl divide-y divide-slate-200 dark:divide-slate-700";

/** The same groups, with this one on the viewer's list. */
function withFollowed(
	groups: MyListedGroup[],
	group: ListedCommunity,
): MyListedGroup[] {
	if (groups.some((own) => own.slug === group.slug)) {
		return groups.map((own) =>
			own.slug === group.slug ? { ...own, following: true } : own,
		);
	}
	return [...groups, { ...group, following: true, status: "none" }];
}

/**
 * The viewer's own groups and starting to read with another from its row,
 * which then joins them.
 */
function useMyGroups(myGroups: MyListedGroup[], username?: string) {
	const { handleNotification } = useNotification();
	const { active, setActive } = useActiveCommunity(username, {
		withFollowed: false,
	});
	// Started from a row here, on top of what the server said, so that a newer
	// copy of the page loses none of them.
	const [started, setStarted] = useState<ListedCommunity[]>([]);
	const [starting, setStarting] = useState(false);
	const mine = started.reduce(withFollowed, myGroups);
	// The row to hand the keyboard back to, once it has moved up.
	const [toFocus, setToFocus] = useState<string | null>(null);
	const focused = useCallback(() => setToFocus(null), []);

	async function read(group: ListedCommunity, byKeyboard: boolean) {
		setStarting(true);
		try {
			await followAndRead(group.slug, setActive, () => {
				setStarted((before) => [...before, group]);
				if (byKeyboard) setToFocus(group.slug);
			});
		} catch {
			handleNotification("error", READ_FAILURE);
		} finally {
			setStarting(false);
		}
	}

	const stateOf = (slug: string): RowState => {
		const own = mine.find((group) => group.slug === slug);
		if (own?.following && active === slug) return "reading";
		return own?.status === "pending" ? "pending" : null;
	};

	return {
		// The one being read with stands first.
		mine: [...mine].sort(
			(left, right) =>
				Number(stateOf(right.slug) === "reading") -
				Number(stateOf(left.slug) === "reading"),
		),
		has: (slug: string) => mine.some((group) => group.slug === slug),
		stateOf,
		read,
		starting,
		toFocus,
		focused,
	};
}

export default function CommunitiesClient({
	initialItems,
	initialTotal,
	myGroups,
	viewer,
	tutorialAlreadyCompleted = false,
	madeAt,
}: Props) {
	useRestoredCopy(madeAt);
	const search = useGroupSearch(initialItems, initialTotal);
	const own = useMyGroups(myGroups, viewer?.username);

	// While searching there is one list; else the viewer's own come first.
	const sectioned = !search.searching && own.mine.length > 0;
	const rest = sectioned
		? search.items.filter((group) => !own.has(group.slug))
		: search.items;

	const row = (group: ListedCommunity) => (
		<GroupRow
			key={group.slug}
			group={group}
			state={own.stateOf(group.slug)}
			onRead={
				viewer && !own.has(group.slug)
					? (byKeyboard) => own.read(group, byKeyboard)
					: null
			}
			busy={own.starting}
			takeFocus={own.toFocus === group.slug}
			onFocused={own.focused}
		/>
	);

	return (
		<div className="min-h-screen bg-gray-50 dark:bg-slate-950">
			<AppHeader user={viewer} loginCallbackUrl="/communities" />

			<main
				id="main-content"
				className="max-w-4xl mx-auto px-4 py-6 flex flex-col sm:grid sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-x-5"
			>
				<header>
					<h1 className="font-lora text-[23px] sm:text-[28px] leading-tight font-bold text-slate-800 dark:text-slate-100">
						Grupos
					</h1>
					<p className="mt-1.5 max-w-[68ch] text-[15px] text-slate-600 dark:text-slate-300">
						Grupos para ler a Bíblia juntos.{" "}
						<span className="hidden sm:inline">
							As notas do grupo que você escolher aparecem primeiro em cada
							capítulo.
						</span>
					</p>
				</header>

				{/* One link for both: at the end on a phone, by the title from there up. */}
				{viewer && (
					<Link
						href="/communities/new"
						data-testid="community-create-link"
						data-tour="communities-create"
						className={buttonClass({
							variant: "outline-faint",
							size: "md",
							className:
								"order-last mt-5 text-center border bg-white dark:bg-slate-900 transition sm:order-none sm:mt-0 sm:col-start-2 sm:row-start-1",
						})}
					>
						Criar um grupo
					</Link>
				)}

				<input
					type="search"
					placeholder="Buscar um grupo pelo nome..."
					aria-label="Buscar um grupo pelo nome"
					value={search.typed}
					onChange={(event) => search.setTyped(event.target.value)}
					data-testid="community-search-input"
					data-tour="communities-search"
					className="mt-4 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand/30 sm:col-span-2"
				/>

				{!sectioned && rest.length === 0 ? (
					<p
						data-testid="communities-empty"
						className="text-center text-sm text-muted py-10 sm:col-span-2"
					>
						Nenhum grupo encontrado.
					</p>
				) : (
					<div
						data-testid="communities-list"
						data-tour="communities-list"
						className="sm:col-span-2"
					>
						{sectioned ? (
							<section aria-labelledby="my-groups-title">
								<h2 id="my-groups-title" className={HEADING}>
									Seus grupos
								</h2>
								<ul data-testid="my-groups" className={ROWS}>
									{own.mine.map(row)}
								</ul>
							</section>
						) : (
							<h2 className="sr-only">
								{search.searching ? "Resultado da busca" : "Todos os grupos"}
							</h2>
						)}
						{rest.length > 0 && (
							<section>
								{sectioned && <h2 className={HEADING}>Outros grupos</h2>}
								<ul
									data-testid="other-groups"
									className={sectioned ? ROWS : `mt-4 ${ROWS}`}
								>
									{rest.map(row)}
								</ul>
							</section>
						)}
					</div>
				)}

				{search.hasMore && (
					<div className="flex justify-center mt-5 sm:col-span-2">
						<Button
							type="button"
							onClick={search.loadMore}
							disabled={search.loading}
							data-testid="communities-load-more"
							variant="secondary"
							size="md"
							className="border transition disabled:opacity-50"
						>
							{search.loading ? "Carregando…" : "Carregar mais"}
						</Button>
					</div>
				)}
			</main>

			<PageTutorial
				name={COMMUNITIES_TUTORIAL_NAME}
				steps={COMMUNITIES_TUTORIAL}
				enabled={Boolean(viewer)}
				alreadyCompleted={tutorialAlreadyCompleted}
			/>
		</div>
	);
}
