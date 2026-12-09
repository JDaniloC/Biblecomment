"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { Button } from "@/components/Button";
import { PageTutorial } from "@/components/Tutorial/PageTutorial";
import {
	COMMUNITY_DETAIL_TUTORIAL,
	COMMUNITY_DETAIL_TUTORIAL_NAME,
} from "@/lib/tutorial-config";
import type { PublicCommunity } from "@/lib/public-community";
import { canSeeMemberNames } from "@/lib/auth-guards";
import { manageSections } from "@/lib/group-manage";
import { GroupActions } from "./GroupActions";
import { useDetailsDraft } from "./GroupDetails";
import { GroupHeader } from "./GroupHeader";
import { GroupManage } from "./GroupManage";
import { GroupNotes } from "./GroupNotes";
import { GroupPeople } from "./GroupPeople";
import { useGroupNotes, type CommunityCommentItem } from "./useGroupNotes";
import { useManage } from "./useManage";
import { useMembership, type Role, type Status } from "./useMembership";
import { usePeople } from "./usePeople";
import { useReadWithGroup } from "./useReadWithGroup";
import { useRequests } from "./useRequests";

interface ViewerSession {
	name: string;
	username: string;
	email?: string | null;
	moderator?: boolean;
}

interface Props {
	community: PublicCommunity;
	initialStatus: Status;
	initialRole: Role;
	/** The group is on the viewer's list. */
	initialFollowing: boolean;
	isCreator: boolean;
	/** Sent only to who may see the people of the community. */
	creatorUsername?: string;
	viewer: ViewerSession | null;
	initialComments: CommunityCommentItem[];
	initialCommentsTotal: number;
}

/** The group as the server last sent it, or as it has been saved here since. */
function useSavedCopy(served: PublicCommunity) {
	const [copy, setCopy] = useState({ served, shown: served });
	if (copy.served !== served) setCopy({ served, shown: served });
	const save = (shown: PublicCommunity) => setCopy({ served, shown });
	return [copy.shown, save] as const;
}

export default function CommunityDetailClient({
	community: served,
	initialStatus,
	initialRole,
	initialFollowing,
	isCreator,
	creatorUsername,
	viewer,
	initialComments,
	initialCommentsTotal,
}: Props) {
	const router = useRouter();
	const [community, saveCommunity] = useSavedCopy(served);
	/** Asks the server for the page again, so that lists and counts follow. */
	const askAgain = () => router.refresh();
	const draft = useDetailsDraft();
	const membership = useMembership({
		served,
		signedIn: Boolean(viewer),
		initialStatus,
		initialRole,
		onLeft: askAgain,
	});
	// Reading with the group is apart from taking part in it.
	const reader = useReadWithGroup(
		community.slug,
		viewer?.username,
		initialFollowing,
	);

	// Participants and site moderators get the people of the community; the
	// others get counts. "Gerenciar" is for who leads it and site moderators.
	const showPeople = canSeeMemberNames(viewer, membership.status);
	const standing = {
		username: viewer?.username ?? "",
		isCreator: Boolean(viewer) && isCreator,
		helps:
			Boolean(viewer) &&
			membership.role === "moderator" &&
			membership.status === "approved",
		siteModerator: viewer?.moderator === true,
	};
	const sections = manageSections(standing);
	// Requests are for who leads: the server gives them to nobody else.
	const leads = sections.includes("pedidos");

	const members = usePeople(community.slug, showPeople, served, {
		onTakenOut: () => {
			membership.countOneLess();
			// Their comments leave the group's.
			askAgain();
		},
		onBehind: askAgain,
	});
	const requests = useRequests(community.slug, leads, served, {
		onApproved: () => {
			membership.countOneMore();
			members.refresh();
			// Their comments are now among the group's.
			askAgain();
		},
		onBehind: askAgain,
	});
	const notes = useGroupNotes(
		community.slug,
		initialComments,
		initialCommentsTotal,
	);
	const manage = useManage(
		sections,
		!(leads && requests.loading) && !(showPeople && members.loading),
	);
	const managing = manage.section !== null;

	const peopleRef = useRef<HTMLElement>(null);
	const manageRef = useRef<HTMLButtonElement>(null);
	// Asked for the people while the tools stood in their place.
	const toPeopleRef = useRef(false);

	// The keyboard goes where the screen goes.
	function showList() {
		peopleRef.current?.scrollIntoView({ block: "start" });
		peopleRef.current?.focus({ preventScroll: true });
	}

	function goToPeople() {
		if (!managing) {
			showList();
			return;
		}
		toPeopleRef.current = true;
		manage.close();
	}

	// The list is only there once the tools are closed.
	useEffect(() => {
		if (managing || !toPeopleRef.current) return;
		toPeopleRef.current = false;
		showList();
	}, [managing]);

	function toggleManage() {
		if (managing) {
			manage.close();
			return;
		}
		requests.refresh();
		members.refresh();
		manage.open();
	}

	function closeManage() {
		manage.close();
		manageRef.current?.focus();
	}

	const manageButton = sections.length > 0 && (
		<Button
			ref={manageRef}
			type="button"
			data-testid="community-manage"
			aria-expanded={managing}
			onClick={toggleManage}
			variant="outline-faint"
			size="md"
			className="inline-flex items-center justify-center gap-2 border transition"
		>
			Gerenciar
			{leads && requests.pending.length > 0 && (
				<span className="text-[11px] font-bold px-1.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200">
					{requests.pending.length}
					<span className="sr-only">
						{requests.pending.length === 1
							? " pedido esperando"
							: " pedidos esperando"}
					</span>
				</span>
			)}
		</Button>
	);

	return (
		<div className="min-h-screen bg-gray-50 dark:bg-slate-950">
			<AppHeader
				user={viewer}
				loginCallbackUrl={`/communities/${community.slug}`}
			/>

			<main
				id="main-content"
				className={`mx-auto px-4 py-6 ${showPeople ? "max-w-5xl" : "max-w-3xl"}`}
			>
				<Link
					href="/communities"
					className="inline-flex items-center gap-1 -mt-2 mb-1 py-2 text-[13px] text-muted hover:text-accent"
				>
					← Grupos
				</Link>

				<GroupHeader
					community={community}
					memberCount={membership.memberCount}
					commentsTotal={initialCommentsTotal}
					lastCommentAt={initialComments[0]?.createdAt ?? null}
					isCreator={isCreator}
					creatorUsername={showPeople ? (creatorUsername ?? null) : null}
					onShowPeople={showPeople ? goToPeople : null}
				>
					<GroupActions
						slug={community.slug}
						signedIn={Boolean(viewer)}
						isCreator={isCreator}
						reader={reader}
						membership={membership}
					>
						{manageButton}
					</GroupActions>
				</GroupHeader>

				<div className="mt-5">
					{managing ? (
						<GroupManage
							community={community}
							sections={sections}
							viewer={standing}
							requests={requests}
							members={members}
							draft={draft}
							onSaved={(saved) => {
								saveCommunity(saved);
								// So that going back to this page shows it as saved.
								askAgain();
							}}
							onDeleted={reader.forget}
							onClose={closeManage}
						/>
					) : (
						<div
							className={
								showPeople
									? "grid gap-5 items-start md:grid-cols-[minmax(0,1fr)_280px]"
									: ""
							}
						>
							<GroupNotes
								notes={notes}
								participates={membership.status === "approved"}
							/>
							{showPeople && (
								<GroupPeople
									people={members.people}
									loading={members.loading}
									failed={members.failed}
									sectionRef={peopleRef}
								/>
							)}
						</div>
					)}
				</div>
			</main>

			<PageTutorial
				name={COMMUNITY_DETAIL_TUTORIAL_NAME}
				steps={COMMUNITY_DETAIL_TUTORIAL}
				enabled
				alreadyCompleted
				autoStart={false}
			/>
		</div>
	);
}
