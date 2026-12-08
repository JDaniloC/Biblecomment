"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { Button } from "@/components/Button";
import { PageTutorial } from "@/components/Tutorial/PageTutorial";
import {
	COMMUNITY_DETAIL_TUTORIAL,
	COMMUNITY_DETAIL_TUTORIAL_NAME,
} from "@/lib/tutorial-config";
import type { PublicCommunity } from "@/lib/public-community";
import { canSeeMemberNames } from "@/lib/auth-guards";
import { GroupActions } from "./GroupActions";
import { GroupHeader } from "./GroupHeader";
import { GroupManage } from "./GroupManage";
import { GroupNotes } from "./GroupNotes";
import { GroupPeople } from "./GroupPeople";
import { useGroupNotes, type CommunityCommentItem } from "./useGroupNotes";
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

export default function CommunityDetailClient({
	community,
	initialStatus,
	initialRole,
	initialFollowing,
	isCreator,
	creatorUsername,
	viewer,
	initialComments,
	initialCommentsTotal,
}: Props) {
	const membership = useMembership({
		slug: community.slug,
		signedIn: Boolean(viewer),
		initialStatus,
		initialRole,
		initialCount: community.memberCount,
	});
	// Reading with the group is apart from taking part in it.
	const reader = useReadWithGroup(
		community.slug,
		viewer?.username,
		initialFollowing,
	);

	// Participants and site moderators get the people of the community; the
	// others get counts. Requests and "Gerenciar" are for who leads it.
	const showPeople = canSeeMemberNames(viewer, membership.status);
	const leads =
		Boolean(viewer) &&
		(isCreator ||
			(membership.role === "moderator" && membership.status === "approved"));

	const members = usePeople(community.slug, showPeople);
	const requests = useRequests(community.slug, leads, () => {
		membership.countOneMore();
		members.refresh();
	});
	const notes = useGroupNotes(
		community.slug,
		initialComments,
		initialCommentsTotal,
	);

	const [managing, setManaging] = useState(false);
	const peopleRef = useRef<HTMLElement>(null);
	const manageRef = useRef<HTMLButtonElement>(null);

	// The keyboard goes where the screen goes.
	function goToPeople() {
		setManaging(false);
		// The list is only there once the tools are closed.
		window.requestAnimationFrame(() => {
			peopleRef.current?.scrollIntoView({ block: "start" });
			peopleRef.current?.focus({ preventScroll: true });
		});
	}

	function closeManage() {
		setManaging(false);
		manageRef.current?.focus();
	}

	const manageButton = leads && (
		<Button
			ref={manageRef}
			type="button"
			data-testid="community-manage"
			aria-expanded={managing}
			onClick={() => setManaging((before) => !before)}
			variant="outline-faint"
			size="md"
			className="inline-flex items-center justify-center gap-2 border transition"
		>
			Gerenciar
			{requests.pending.length > 0 && (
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
					{managing && leads ? (
						<GroupManage
							slug={community.slug}
							name={community.name}
							isCreator={isCreator}
							requests={requests}
							members={members}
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
