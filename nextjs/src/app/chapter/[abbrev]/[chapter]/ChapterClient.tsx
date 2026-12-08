"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useNotification } from "@/contexts/NotificationContext";
import { useConfirm } from "@/contexts/ConfirmContext";
import { commentsService } from "@/services/comments";
import { readActive, useActiveCommunity } from "@/lib/hooks/useCommunityFilter";
import {
	judgeGroup,
	splitByGroup,
	type ReadingGroup,
} from "@/lib/reading-group";
import { CloseIcon } from "@/components/CloseIcon";
import { useReadingTime } from "@/lib/hooks/useReadingTime";
import { haptic } from "@/lib/haptic";
import { Book } from "@/domain/entities/Book";
import { Verse } from "@/domain/entities/Verse";
import type { CommentData } from "@/lib/comment-data";
import { ChapterReader } from "@/components/ChapterReader/ChapterReader";
import { ReadingSettingsButton } from "@/components/ReadingSettings";
import { AppHeader } from "@/components/AppHeader";
import Tutorial from "@/components/Tutorial/Tutorial";
import { useTutorial } from "@/lib/use-tutorial";
import { CHAPTER_TUTORIAL, CHAPTER_TUTORIAL_NAME } from "@/lib/tutorial-config";
import { MarkAsReadButton } from "@/components/MarkAsReadButton";
import {
	TAG_META,
	TAG_ORDER,
	getTagMetaOrNeutral,
	normalizeTags,
} from "@/lib/tag-meta";
import { TagIcon } from "@/components/TagIcon";
import { TagBadges } from "@/components/TagBadges";
import { ShareCommentButton } from "@/components/ShareCommentButton";
import {
	toggleLikeAction,
	reportCommentAction,
	deleteCommentAction,
	createCommentAction,
	updateCommentAction,
} from "@/app/actions/comments";
import { setCommentVerifiedAction } from "@/app/actions/moderation";
import { COMMENT_CHANGED_NOTICE } from "@/lib/verification-messages";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { useAudioPlayer } from "@/contexts/AudioPlayerContext";
import { ChapterListenBar } from "@/components/AudioPlayer/ChapterListenBar";
import { ChapterArrows } from "@/components/BookNavigator/ChapterArrows";
import { useBooks } from "@/components/BookNavigator/useBooks";
import { useBookNav } from "@/contexts/BookNavContext";
import { adjacentChapter, chapterHref, type ChapterRef } from "@/lib/bible-nav";
import { Button, buttonClass } from "@/components/Button";
import { CommentText } from "@/components/CommentText";
import { CitedInSection } from "@/components/CitedInSection";
import { InsertSourceButton } from "@/components/InsertSourceButton";
import type { BibleReference } from "@/lib/bible-references";
import type { VerseCitation } from "@/lib/citations";
import { useCommentArrival } from "./useCommentArrival";
import {
	COMMENT_MAX_LENGTH,
	COMMENT_MIN_LENGTH,
	commentLength,
} from "@/lib/comment-sources";
import { printHref } from "@/lib/print-chapter";

interface SessionUser {
	name: string;
	email: string;
	username: string;
	moderator: boolean;
}

interface Props {
	book: Book;
	verses: Verse[];
	chapter: number;
	/**
	 * The signed-in user, or null for an anonymous reader. Reading is
	 * always allowed; write actions (composing, liking, reporting, opening
	 * a discussion, deleting) bounce through /login when user is null.
	 */
	user: SessionUser | null;
	/**
	 * Has the user completed the chapter tutorial on any device? Sourced from
	 * the auth session (JWT, populated at login). Lets the tour skip itself
	 * for a fresh browser of an already-onboarded user without waiting on
	 * localStorage. Always false for anonymous readers.
	 */
	tutorialAlreadyCompleted: boolean;
	/**
	 * Whether the signed-in user has marked this chapter as read.
	 * Always false for anonymous readers (the button hides for them too).
	 */
	alreadyRead: boolean;
	/**
	 * Per-verse comment counts (non-title) and total title-mode comment count,
	 * pre-computed server-side. When provided, ChapterClient paints badges on
	 * first render and skips the mount-time axios fetch.
	 */
	initialCountMap?: Record<string, number>;
	initialTitleCount?: number;
}

function dateFormat(str: string) {
	try {
		return new Date(str).toLocaleDateString("pt-BR", {
			day: "2-digit",
			month: "2-digit",
			year: "numeric",
		});
	} catch {
		return str;
	}
}

function VerseQuote({
	verse,
	className,
	testId,
}: {
	verse: Verse;
	className: string;
	testId?: string;
}) {
	return (
		<div
			data-testid={testId}
			className={`bg-slate-50 dark:bg-slate-800 border-l-[2.667px] border-solid border-slate-300 dark:border-slate-600 rounded-r-md py-[9px] px-3 ${className}`}
		>
			<p className="bc-text text-[13px] text-slate-600 dark:text-slate-300 leading-5 m-0">
				{verse.verseNumber}. {verse.text}
			</p>
		</div>
	);
}

// skipcq: JS-R1005 - splitting this component is a refactor of its own
export default function ChapterClient({
	book,
	verses,
	chapter,
	user,
	tutorialAlreadyCompleted,
	alreadyRead,
	initialCountMap,
	initialTitleCount,
}: Props) {
	const router = useRouter();
	const { handleNotification } = useNotification();
	const confirm = useConfirm();
	const {
		state: audioState,
		seekToVerse,
		isChapterAvailable,
		isVerseAudioAvailable,
		playVerse,
	} = useAudioPlayer();
	const audioOnThisChapter =
		audioState.abbrev === book.abbrev && audioState.chapter === chapter;
	// True whenever *some* bottom audio bar (idle prompt or engaged mini
	// player) can be showing — used to keep that bar from covering the
	// chapter's own bottom content (prev/next links).
	const audioBarVisible =
		isChapterAvailable(book.abbrev, chapter) || audioState.status !== "idle";
	// The mini player is one row taller while another chapter is engaged.
	const audioElsewhere = audioState.status !== "idle" && !audioOnThisChapter;

	// Accrue reading time toward the daily streak session (logged-in only).
	useReadingTime(Boolean(user));

	const [selectedVerse, setSelectedVerse] = useState<Verse | null>(null);
	const [isTitleMode, setIsTitleMode] = useState(false);
	// The verse the panel was sent to by a reference, quoted on small screens
	// where the panel covers the text.
	const [referencedVerse, setReferencedVerse] = useState<number | null>(null);
	const [comments, setComments] = useState<CommentData[]>([]);
	const [titleComments, setTitleComments] = useState<CommentData[]>([]);
	const [loadingComments, setLoadingComments] = useState(false);
	// The group being read with, as the server last described it, and the one
	// the panel's list was fetched with.
	const [groupInfo, setGroupInfo] = useState<ReadingGroup | null>(null);
	const [listGroup, setListGroup] = useState<string | null>(null);
	// Counts the list requests, so that only the latest answer is shown.
	const listRequestRef = useRef(0);
	// The latest list request failed, and the verse `comments` belongs to.
	const [listFailed, setListFailed] = useState(false);
	const listVerseRef = useRef<number | null>(null);
	const [countMap, setCountMap] = useState<Record<string, number>>(
		initialCountMap ?? {},
	);
	const [titleCount, setTitleCount] = useState(initialTitleCount ?? 0);
	// Counts are seeded from server props; only refetch client-side when the
	// server didn't supply them (legacy callers / tests). Future writes update
	// the maps directly via setCountMap / setTitleCount so no refresh is needed.
	const hasInitialCounts =
		initialCountMap !== undefined && initialTitleCount !== undefined;

	const [composing, setComposing] = useState(false);
	const [composeText, setComposeText] = useState("");
	const composeRef = useRef<HTMLTextAreaElement>(null);
	const composeLength = commentLength(composeText);
	const [composeTags, setComposeTags] = useState<Record<string, boolean>>({
		devocional: false,
		exegese: false,
		pessoal: false,
		inspirado: false,
	});
	// The picker now lives in the AppHeader profile dropdown (plan_community
	// follow-up). The reader only needs `active` to drive the comment
	// partition — skip the followed-list fetch on every chapter load.
	const community = useActiveCommunity(user?.username, {
		withFollowed: false,
	});
	const [composeSubmitting, setComposeSubmitting] = useState(false);
	const [editingComment, setEditingComment] = useState<CommentData | null>(
		null,
	);
	// Which comment's kebab “⋯” actions menu is open (null = none). One menu
	// open at a time across the per-comment map.
	const [openMenuId, setOpenMenuId] = useState<string | null>(null);
	// True when the last-opened menu didn't have room to drop down (trigger
	// near the bottom of the scrollable sidebar) and should open upward instead.
	const [menuOpensUp, setMenuOpensUp] = useState(false);
	const [editText, setEditText] = useState("");
	const editRef = useRef<HTMLTextAreaElement>(null);
	const editLength = commentLength(editText);
	const [editTags, setEditTags] = useState<Record<string, boolean>>({
		devocional: false,
		exegese: false,
		pessoal: false,
		inspirado: false,
	});

	const sidebarRef = useRef<HTMLDivElement>(null);
	const commentListRef = useRef<HTMLDivElement>(null);
	// Set once a reference has moved the text: closing the panel then lands on
	// this verse (0 = the top), not on the spot where the panel was opened.
	const landingVerseRef = useRef<number | null>(null);

	// Arriving at "#12": Next does not update :target, so point the verse out.
	const [focusVerse, setFocusVerse] = useState<number | null>(null);
	useEffect(() => {
		const verseNumber = Number(window.location.hash.slice(1));
		const item = verseNumber
			? document.getElementById(String(verseNumber))
			: null;
		if (!item) return undefined;
		item.scrollIntoView({ block: "center" });
		setFocusVerse(verseNumber);
		const timer = window.setTimeout(() => setFocusVerse(null), 2500);
		return () => window.clearTimeout(timer);
	}, [book.abbrev, chapter]);

	// Onboarding tour. Renders on first visit (any chapter) until the user
	// finishes or skips it. URL ?tour=1 forces a re-run regardless of the
	// localStorage flag — used by the "Refazer tutorial" button on /profile.
	// useSearchParams (App Router hook) is the hydration-safe way to read
	// the query string; reading window.location.search directly during
	// render trips a SSR/CSR mismatch in production.
	// syncServer + initialFromServer give us cross-device behavior: the JWT
	// carries `tutorialsCompleted`, so a fresh browser of an already-onboarded
	// user skips the tour without waiting on localStorage. The tour is
	// skipped entirely for anonymous readers — the actions it teaches all
	// require an account anyway.
	const tutorial = useTutorial(CHAPTER_TUTORIAL_NAME, {
		syncServer: Boolean(user),
		initialFromServer: tutorialAlreadyCompleted,
	});
	const searchParams = useSearchParams();
	const forceTour = searchParams?.get("tour") === "1";
	const [manualTour, setManualTour] = useState(false);

	useEffect(() => {
		const handleStartTour = () => setManualTour(true);
		window.addEventListener("bc:start-tour", handleStartTour);
		return () => window.removeEventListener("bc:start-tour", handleStartTour);
	}, []);

	// Someone who followed a link to one comment is there for it: the tour waits
	// for another visit. Read once, as the address loses the parameter.
	const [cameForComment] = useState(() => Boolean(searchParams?.get("c")));
	const showTutorial =
		manualTour ||
		(Boolean(user) &&
			(forceTour || (!cameForComment && tutorial.isCompleted === false)));

	// Until the book list arrives, stay inside this book; with it, the first and
	// last chapters lead into the neighbouring books.
	const { books } = useBooks();
	const navBooks = books.length ? books : [book];
	const prevRef = adjacentChapter(navBooks, book.abbrev, chapter, -1);
	const nextRef = adjacentChapter(navBooks, book.abbrev, chapter, 1);
	const prevHref = prevRef ? chapterHref(prevRef) : null;
	const nextHref = nextRef ? chapterHref(nextRef) : null;
	const refLabel = (ref: ChapterRef, short: string) =>
		ref.abbrev === book.abbrev
			? `${short} ${ref.chapter}`
			: `${ref.name} ${ref.chapter}`;
	const bookNav = useBookNav();

	const reading = groupInfo?.slug === community.active ? groupInfo : null;
	const activeComments = isTitleMode ? titleComments : comments;
	// Nothing to show because it did not come, which is not the same as none.
	const notLoaded = listFailed && activeComments.length === 0;
	// With a group on, its comments come first and the rest follow a heading,
	// which stands where `rows` has a null. Nothing is left out.
	const split =
		reading && listGroup === community.active
			? splitByGroup(activeComments)
			: null;
	const rows: (CommentData | null)[] = split?.others.length
		? [...split.group, null, ...split.others]
		: activeComments;
	// Visible comments of the whole chapter: with none, there is nothing to print.
	const commentTotal = Object.values(countMap).reduce(
		(sum, count) => sum + count,
		titleCount,
	);

	// What an answer says about the group it was asked about: one that no
	// longer exists, or left the reader's list, stops applying.
	const { setActive } = community;
	const applyGroup = useCallback(
		(asked: string | null, group: ReadingGroup | null | undefined) => {
			const verdict = judgeGroup(asked, readActive(user?.username), group);
			if (verdict === "clear") setActive(null);
			if (verdict === "keep") setGroupInfo(group ?? null);
		},
		[setActive, user?.username],
	);

	const loadCounts = useCallback(async () => {
		try {
			const res = await commentsService.getForChapter(
				book.abbrev,
				chapter,
				community.active,
			);
			applyGroup(community.active, res.group);
			const tc = (res.titleComments ?? []) as unknown as CommentData[];
			const vc = [
				...((res.prioritized ?? []) as unknown as CommentData[]),
				...((res.others ?? []) as unknown as CommentData[]),
			];
			setTitleCount(tc.length);
			const map: Record<string, number> = {};
			vc.forEach((c) => {
				if (c.verseId) map[c.verseId] = (map[c.verseId] ?? 0) + 1;
			});
			setCountMap(map);
		} catch {
			// Comment counts are non-critical UI metadata; failures shouldn't surface.
		}
	}, [book.abbrev, chapter, community.active, applyGroup]);

	// Escape closes the kebab actions menu. Outside-click is handled by the
	// fixed backdrop button rendered behind the open menu.
	useEffect(() => {
		if (openMenuId === null) return undefined;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") setOpenMenuId(null);
		};
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("keydown", onKey);
		};
	}, [openMenuId]);

	useEffect(() => {
		// Skip the first paint when SSR already provided counts (no filter), but
		// re-fetch on every filter change so the per-verse badges reflect the
		// selected communities.
		if (hasInitialCounts && community.active === null) return;
		loadCounts();
	}, [hasInitialCounts, loadCounts, community.active]);

	// Loads what the panel lists: a verse's comments, or with no verse the
	// chapter overview. `failure` marks a request the reader asked for, which
	// shows the spinner and says when it fails; a change of group does neither.
	const loadList = useCallback(
		async (verse: Verse | null, failure?: string) => {
			listRequestRef.current += 1;
			const ticket = listRequestRef.current;
			const asked = community.active;
			if (failure) setLoadingComments(true);
			try {
				const res = verse
					? await commentsService.getForVerse(
							book.abbrev,
							chapter,
							verse.verseNumber,
							asked,
						)
					: await commentsService.getForChapter(book.abbrev, chapter, asked);
				if (ticket !== listRequestRef.current) return;
				if (verse) {
					listVerseRef.current = verse.verseNumber;
					setComments([
						...((res.prioritized ?? []) as unknown as CommentData[]),
						...((res.others ?? []) as unknown as CommentData[]),
					]);
				} else {
					setTitleComments(
						(res.titleComments ?? []) as unknown as CommentData[],
					);
				}
				setListFailed(false);
				setListGroup(asked);
				applyGroup(asked, res.group);
			} catch {
				if (ticket !== listRequestRef.current) return;
				// What was on screen may be another verse's: it must not stay under
				// this one's name. A reload for another group keeps this verse's own.
				if (!verse) {
					if (failure) setTitleComments([]);
				} else if (failure || listVerseRef.current !== verse.verseNumber) {
					listVerseRef.current = null;
					setComments([]);
				}
				setListFailed(true);
				if (failure) handleNotification("error", failure);
			} finally {
				if (ticket === listRequestRef.current) setLoadingComments(false);
			}
		},
		[book.abbrev, chapter, community.active, applyGroup, handleNotification],
	);

	/** Asks again for the list the panel is showing. */
	const reloadList = useCallback(
		() =>
			loadList(
				isTitleMode ? null : selectedVerse,
				"Erro ao carregar comentários.",
			),
		[loadList, isTitleMode, selectedVerse],
	);

	// Reload the open panel's comments whenever the group changes, so the
	// sidebar follows the choice without being closed and reopened. The open*
	// helpers can't be used here: on the verse already selected they close it.
	useEffect(() => {
		if (isTitleMode) loadList(null);
		else if (selectedVerse) loadList(selectedVerse);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [community.active]);

	const openTitlePanel = useCallback(async () => {
		if (landingVerseRef.current !== null) landingVerseRef.current = 0;
		setIsTitleMode(true);
		setSelectedVerse(null);
		setReferencedVerse(null);
		setComposing(false);
		await loadList(null, "Erro ao carregar comentários do capítulo.");
	}, [loadList]);

	const openVersePanel = useCallback(
		async (verse: Verse) => {
			setReferencedVerse(null);
			if (landingVerseRef.current !== null) {
				landingVerseRef.current = verse.verseNumber;
			}
			if (selectedVerse?._id === verse._id && !isTitleMode) {
				setSelectedVerse(null);
				setComposing(false);
				return;
			}
			setIsTitleMode(false);
			setSelectedVerse(verse);
			setComposing(false);
			await loadList(verse, "Erro ao carregar comentários.");
		},
		[isTitleMode, selectedVerse, loadList],
	);

	// From a link to one comment, as in the notes of a group.
	const arrivedAt = useCommentArrival({
		verses,
		openVerse: openVersePanel,
		openOverview: openTitlePanel,
		listRef: commentListRef,
		listReady: !loadingComments && listGroup === community.active,
		comments: activeComments,
	});

	const handleClose = useCallback(() => {
		setSelectedVerse(null);
		setIsTitleMode(false);
		setReferencedVerse(null);
		setComposing(false);
		setComments([]);
		setTitleComments([]);
		setListFailed(false);
		listVerseRef.current = null;
	}, []);

	// The open chapter is handled right here; anything else navigates. Letting
	// the link go to the URL already shown would replace the panel's history entry.
	const followReference = useCallback(
		(reference: Pick<BibleReference, "abbrev" | "chapter" | "verse">) => {
			if (reference.abbrev !== book.abbrev || reference.chapter !== chapter) {
				return false;
			}
			const verse = verses.find((v) => v.verseNumber === reference.verse);
			if (!verse) {
				landingVerseRef.current = 0;
				handleClose();
				window.scrollTo({ top: 0 });
				return true;
			}
			landingVerseRef.current = verse.verseNumber;
			document
				.getElementById(String(verse.verseNumber))
				?.scrollIntoView({ block: "center" });
			// openVersePanel closes the panel on its own verse, so skip it then.
			if (selectedVerse?._id !== verse._id || isTitleMode) {
				openVersePanel(verse);
				// The spinner replaces the followed link, dropping focus to <body>.
				commentListRef.current?.focus({ preventScroll: true });
			}
			setReferencedVerse(verse.verseNumber);
			commentListRef.current?.scrollTo({ top: 0 });
			return true;
		},
		[
			book.abbrev,
			chapter,
			verses,
			selectedVerse,
			isTitleMode,
			openVersePanel,
			handleClose,
		],
	);

	// Goes to where a citing comment was written. No verse means a chapter's
	// overview: the open chapter's is shown in this very panel.
	const followCitation = useCallback(
		(citation: VerseCitation) => {
			if (
				citation.verse !== undefined ||
				citation.abbrev !== book.abbrev ||
				citation.chapter !== chapter
			) {
				return followReference(citation);
			}
			openTitlePanel();
			// As above: the followed link is about to leave the panel.
			commentListRef.current?.focus({ preventScroll: true });
			commentListRef.current?.scrollTo({ top: 0 });
			return true;
		},
		[book.abbrev, chapter, followReference, openTitlePanel],
	);

	const resetCompose = useCallback(() => {
		setComposeText("");
		setComposeTags({
			devocional: false,
			exegese: false,
			pessoal: false,
			inspirado: false,
		});
		setComposing(false);
	}, []);

	// Push the visitor to /login with a callback that returns them right
	// back to where they were trying to act. Called by every write handler
	// when `user` is null.
	const requireLogin = useCallback(() => {
		if (typeof window === "undefined") {
			router.push("/login");
			return;
		}
		const cb = encodeURIComponent(
			window.location.pathname + window.location.search,
		);
		router.push(`/login?callbackUrl=${cb}`);
	}, [router]);

	const handleCompose = useCallback(
		async (e: React.FormEvent) => {
			e.preventDefault();
			if (!user) {
				requireLogin();
				return;
			}
			const { tooShort, tooLong } = commentLength(composeText);
			if (tooShort || tooLong) {
				handleNotification(
					"info",
					`Comentário deve ter entre ${COMMENT_MIN_LENGTH} e ${COMMENT_MAX_LENGTH} caracteres.`,
				);
				return;
			}
			const tagList = Object.entries(composeTags)
				.filter(([, v]) => v)
				.map(([k]) => k);
			setComposeSubmitting(true);
			const listed = listRequestRef.current;
			try {
				const verseId = isTitleMode
					? `${book.abbrev}/${chapter}`
					: `${book.abbrev}/${chapter}/${selectedVerse?.verseNumber ?? 1}`;
				const result = await createCommentAction(verseId, {
					onTitle: isTitleMode,
					text: composeText,
					tags: tagList,
				});
				if (!result.ok) {
					handleNotification("error", result.error || "Erro ao publicar.");
					return;
				}
				const created: CommentData = {
					...(result.data as unknown as CommentData),
					fromGroup: reading?.viewerIsMember ?? false,
				};
				handleNotification("success", "Comentário publicado!");
				if (isTitleMode) {
					setTitleComments((prev) => [created, ...prev]);
					setTitleCount((n) => n + 1);
				} else {
					setComments((prev) => [created, ...prev]);
					const selectedVerseId = selectedVerse?._id;
					if (selectedVerseId) {
						setCountMap((prev) => ({
							...prev,
							[selectedVerseId]: (prev[selectedVerseId] ?? 0) + 1,
						}));
					}
				}
				resetCompose();
				// The list never came: the new comment alone would pass for all of
				// it. Not if the reader has asked for another list meanwhile.
				if (listFailed && listed === listRequestRef.current) await reloadList();
			} finally {
				setComposeSubmitting(false);
			}
		},
		[
			user,
			requireLogin,
			composeText,
			composeTags,
			isTitleMode,
			book.abbrev,
			chapter,
			selectedVerse,
			handleNotification,
			resetCompose,
			reading,
			listFailed,
			reloadList,
		],
	);

	const handleLike = useCallback(
		async (id: string) => {
			if (!user) {
				requireLogin();
				return;
			}
			haptic("tap");
			const result = await toggleLikeAction(id);
			if (!result.ok) {
				handleNotification("error", "Erro ao curtir.");
				return;
			}
			// The action returns { commentId, likeCount, likedByMe } — only those
			// two fields change on the affected card.
			const { likeCount, likedByMe } = result.data;
			const updater = (prev: CommentData[]) =>
				prev.map((c) => (c._id === id ? { ...c, likeCount, likedByMe } : c));
			setComments(updater);
			setTitleComments(updater);
		},
		[user, requireLogin, handleNotification],
	);

	const handleReport = useCallback(
		async (id: string) => {
			if (!user) {
				requireLogin();
				return;
			}
			const ok = await confirm({
				title: "Reportar este comentário?",
				description:
					"Use essa opção apenas para conteúdo abusivo, ofensivo ou fora do tema. A moderação será notificada.",
				confirmLabel: "Reportar",
				variant: "danger",
			});
			if (!ok) return;
			const result = await reportCommentAction(id);
			if (!result.ok) {
				handleNotification("error", "Erro ao reportar.");
				return;
			}
			handleNotification("info", "Comentário reportado.");
		},
		[user, requireLogin, handleNotification, confirm],
	);

	// Moderator-only: give or remove the admin-verified badge on a comment
	// without bouncing to /admin/moderation. Updates both lists so the checkmark
	// next to the username refreshes immediately. What is asked for follows the
	// menu label, and the text shown goes along (see setCommentVerifiedAction).
	const handleToggleVerified = useCallback(
		async (id: string, verified: boolean, seenText: string) => {
			if (!user?.moderator) return;
			const result = await setCommentVerifiedAction(id, verified, seenText);
			if (!result.ok) {
				const messages: Record<string, string> = {
					Forbidden: "Sem permissão.",
					Changed: COMMENT_CHANGED_NOTICE,
				};
				handleNotification(
					"error",
					messages[result.error] ?? "Erro ao alterar verificação.",
				);
				return;
			}
			const updated = result.data;
			const patch = (c: CommentData): CommentData =>
				c._id === id
					? {
							...c,
							verified: updated.verified ?? false,
							verifiedBy: updated.verifiedBy,
						}
					: c;
			setComments((prev) => prev.map(patch));
			setTitleComments((prev) => prev.map(patch));
			handleNotification(
				"success",
				updated.verified ? "Comentário verificado." : "Verificação removida.",
			);
		},
		[user, handleNotification],
	);

	const handleDelete = useCallback(
		async (id: string) => {
			if (!user) {
				requireLogin();
				return;
			}
			const ok = await confirm({
				title: "Excluir este comentário?",
				description: "Esta ação não pode ser desfeita.",
				confirmLabel: "Excluir",
				variant: "danger",
			});
			if (!ok) return;
			const result = await deleteCommentAction(id);
			if (!result.ok) {
				handleNotification(
					"error",
					result.error === "Forbidden" ? "Sem permissão." : "Erro ao excluir.",
				);
				return;
			}
			setComments((prev) => prev.filter((c) => c._id !== id));
			setTitleComments((prev) => prev.filter((c) => c._id !== id));
			handleNotification("success", "Comentário excluído.");
		},
		[user, requireLogin, handleNotification, confirm],
	);

	const startEdit = useCallback((comment: CommentData) => {
		setEditingComment(comment);
		setEditText(comment.text);
		const tagMap: Record<string, boolean> = {
			devocional: false,
			exegese: false,
			pessoal: false,
			inspirado: false,
		};
		normalizeTags(comment.tags).forEach((t) => {
			if (t in tagMap) tagMap[t] = true;
		});
		setEditTags(tagMap);
	}, []);

	const handleEditSave = useCallback(
		async (e: React.FormEvent) => {
			e.preventDefault();
			if (!editingComment) return;
			const { tooShort, tooLong } = commentLength(editText);
			if (tooShort || tooLong) {
				handleNotification(
					"info",
					`Comentário deve ter entre ${COMMENT_MIN_LENGTH} e ${COMMENT_MAX_LENGTH} caracteres.`,
				);
				return;
			}
			const tagList = Object.entries(editTags)
				.filter(([, v]) => v)
				.map(([k]) => k);
			const result = await updateCommentAction(editingComment._id, {
				text: editText,
				tags: tagList,
			});
			if (!result.ok) {
				handleNotification("error", "Erro ao editar.");
				return;
			}
			const updated = result.data as unknown as CommentData;
			// Editing does not change whose comment it is.
			const replace = (row: CommentData) =>
				row._id === editingComment._id
					? { ...updated, fromGroup: row.fromGroup }
					: row;
			setComments((prev) => prev.map(replace));
			setTitleComments((prev) => prev.map(replace));
			handleNotification("success", "Comentário editado!");
			setEditingComment(null);
		},
		[editingComment, editText, editTags, handleNotification],
	);

	const handleDiscussion = useCallback(
		(commentId: string) => {
			if (!user) {
				requireLogin();
				return;
			}
			// Open the comment's discussions page: it lists existing threads
			// anchored to this comment and offers a "Nova discussão" CTA.
			router.push(`/discussion/${book.abbrev}/comment/${commentId}`);
		},
		[user, requireLogin, book.abbrev, router],
	);

	const showSidebar = selectedVerse !== null || isTitleMode;

	// Keyboard navigation: ← / → for chapters, Esc to close the comment
	// sidebar. Skip when the user is typing in an input/textarea or when a
	// modifier key is pressed (so browser shortcuts still work).
	useEffect(() => {
		function onKey(e: KeyboardEvent) {
			// An open window owns the keys. On Escape it may be gone by now, hence
			// both checks.
			if (e.defaultPrevented || document.querySelector('[aria-modal="true"]'))
				return;
			if (e.metaKey || e.ctrlKey || e.altKey) return;
			const target = e.target as HTMLElement | null;
			const tag = target?.tagName;
			if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable)
				return;
			// With the books panel on top, Escape is its to handle.
			if (e.key === "Escape" && showSidebar && !bookNav.isOpen) {
				e.preventDefault();
				handleClose();
			} else if (
				e.key === "ArrowRight" &&
				nextHref &&
				!showSidebar &&
				!bookNav.isOpen
			) {
				e.preventDefault();
				router.push(nextHref);
			} else if (
				e.key === "ArrowLeft" &&
				prevHref &&
				!showSidebar &&
				!bookNav.isOpen
			) {
				e.preventDefault();
				router.push(prevHref);
			}
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [showSidebar, bookNav.isOpen, nextHref, prevHref, router, handleClose]);

	// The comment panel is a focused full-screen task on mobile — hide the
	// global bottom tab bar while it is open (see globals.css .bc-hide-tabbar).
	useEffect(() => {
		if (!showSidebar) return undefined;
		document.body.classList.add("bc-hide-tabbar");
		return () => {
			document.body.classList.remove("bc-hide-tabbar");
		};
	}, [showSidebar]);

	// Android / browser back must CLOSE the open comment panel, not navigate
	// away. In a standalone PWA the system back maps to history.back(); with
	// no synthetic history entry it pops the page — and EXITS the app when
	// the chapter is the first entry (PWA launched from icon / share deep
	// link). Push one entry while the panel is open; a popstate (back) then
	// just closes it. On a non-back close (X / Esc / re-tapping the same
	// verse) we pop our own entry to keep the history stack balanced —
	// skipped if we navigated away (pathname changed, e.g. tapping an
	// in-panel @username link) so we don't hijack that navigation.
	useEffect(() => {
		if (!showSidebar || typeof window === "undefined") return undefined;
		const openedAtPath = window.location.pathname;
		let poppedByBack = false;
		landingVerseRef.current = null;
		// The browser restores the old scroll position right after popstate, so
		// a reference's landing spot is applied one frame later.
		const land = () => {
			const verseNumber = landingVerseRef.current;
			if (verseNumber === null) return;
			window.requestAnimationFrame(() => {
				if (verseNumber === 0) window.scrollTo({ top: 0 });
				else
					document
						.getElementById(String(verseNumber))
						?.scrollIntoView({ block: "center" });
			});
		};
		window.history.pushState({ bcPanel: true }, "");
		const onPop = () => {
			poppedByBack = true;
			land();
			handleClose();
		};
		window.addEventListener("popstate", onPop);
		return () => {
			window.removeEventListener("popstate", onPop);
			if (
				!poppedByBack &&
				window.location.pathname === openedAtPath &&
				(window.history.state as { bcPanel?: boolean } | null)?.bcPanel === true
			) {
				window.addEventListener("popstate", land, { once: true });
				window.history.back();
			}
		};
	}, [showSidebar, handleClose]);

	// Swipe-to-navigate (touch only, mobile). Threshold ~60px horizontal,
	// ignored if vertical movement dominates (avoids hijacking scrolls)
	// or if the sidebar is open (would conflict with closing the drawer).
	const touchStart = useRef<{ x: number; y: number } | null>(null);
	const onTouchStart = useCallback(
		(e: React.TouchEvent) => {
			if (showSidebar) return;
			const touch = e.touches[0];
			touchStart.current = { x: touch.clientX, y: touch.clientY };
		},
		[showSidebar],
	);
	const onTouchEnd = useCallback(
		(e: React.TouchEvent) => {
			const start = touchStart.current;
			touchStart.current = null;
			if (!start) return;
			const touch = e.changedTouches[0];
			const dx = touch.clientX - start.x;
			const dy = touch.clientY - start.y;
			if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx)) return;
			if (dx < 0 && nextHref) router.push(nextHref);
			else if (dx > 0 && prevHref) router.push(prevHref);
		},
		[nextHref, prevHref, router],
	);

	const sidebarTitle = isTitleMode
		? `${book.name} ${chapter}`
		: selectedVerse
			? `${book.abbrev.charAt(0).toUpperCase() + book.abbrev.slice(1)} ${chapter}:${selectedVerse.verseNumber}`
			: "";

	const sidebarRef2 = sidebarRef;

	return (
		<div className="min-h-screen flex flex-col bg-[#f9f9f7] dark:bg-slate-950">
			<AppHeader
				user={user}
				loginCallbackUrl={`/verses/${book.abbrev}/${chapter}`}
				trailing={<ReadingSettingsButton />}
			/>
			{!showSidebar && (
				<ChapterListenBar abbrev={book.abbrev} chapter={chapter} />
			)}
			{!showSidebar && !bookNav.isOpen && (
				<ChapterArrows prev={prevRef} next={nextRef} />
			)}

			<div className="flex flex-1 relative min-h-0">
				<main
					id="main-content"
					onTouchStart={onTouchStart}
					onTouchEnd={onTouchEnd}
					className={`bc-reading flex-1 overflow-y-auto transition-[padding] duration-200 ${showSidebar ? "md:pr-[var(--bc-panel,420px)]" : ""} ${audioElsewhere ? "pb-28" : audioBarVisible ? "pb-16" : ""}`}
				>
					<div className="max-w-[var(--bc-measure,680px)] mx-auto px-6 py-10">
						<div className="lg:hidden flex items-center gap-4 mb-2 text-sm text-gray-400 dark:text-gray-500">
							<button
								type="button"
								onClick={bookNav.toggle}
								aria-haspopup="dialog"
								data-testid="chapter-books-button"
								className="hover:text-blue-600 dark:hover:text-blue-400 transition"
							>
								Livros ▾
							</button>
							{prevRef && prevHref && (
								<Link
									href={prevHref}
									className="hover:text-blue-600 dark:hover:text-blue-400 transition"
								>
									{refLabel(prevRef, "Cap.")}
								</Link>
							)}
							<span className="flex-1" />
							{nextRef && nextHref && (
								<Link
									href={nextHref}
									className="hover:text-blue-600 dark:hover:text-blue-400 transition"
								>
									{refLabel(nextRef, "Cap.")}
								</Link>
							)}
						</div>

						<div className="flex items-center justify-center gap-3 mt-6 mb-3">
							<button
								type="button"
								onClick={openTitlePanel}
								className="flex items-center gap-2 hover:opacity-80 transition"
							>
								<h1 className="font-serif font-bold text-slate-800 dark:text-slate-100 tracking-[1.9px] uppercase text-[clamp(24px,4vw,38px)]">
									{book.name} {chapter}
								</h1>
								<svg
									width="18"
									height="18"
									viewBox="0 0 24 24"
									fill="none"
									stroke="#94a3b8"
									strokeWidth="2"
									strokeLinecap="round"
									strokeLinejoin="round"
								>
									<polyline points="6 9 12 15 18 9" />
								</svg>
							</button>
						</div>

						<div className="flex flex-wrap items-center justify-center gap-3 mb-6">
							{/* The tour points at the read button alone. */}
							<div data-tour="mark-read-button" className="flex empty:hidden">
								<MarkAsReadButton
									abbrev={book.abbrev}
									chapter={chapter}
									initialRead={alreadyRead}
									enabled={Boolean(user)}
								/>
							</div>
							{commentTotal > 0 && (
								<Link
									href={printHref(book.abbrev, chapter, community.active)}
									prefetch={false}
									rel="nofollow"
									data-testid="chapter-print-link"
									title="Imprimir ou salvar em PDF os comentários"
									className={buttonClass({
										variant: "toggle",
										className:
											"inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-[13px] font-medium border transition",
									})}
								>
									<svg
										width="14"
										height="14"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										strokeWidth="2"
										strokeLinecap="round"
										strokeLinejoin="round"
										aria-hidden="true"
									>
										<polyline points="6 9 6 2 18 2 18 9" />
										<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
										<rect x="6" y="14" width="12" height="8" />
									</svg>
									<span>Imprimir</span>
								</Link>
							)}
						</div>

						{/* Active community picker moved to the AppHeader profile
                dropdown in the plan_community follow-up. The reader still
                reads the active slug from localStorage to partition
                comments — only the chooser surface changed. */}

						{(titleCount > 0 || isTitleMode) && (
							<button
								type="button"
								data-tour="chapter-overview-btn"
								onClick={openTitlePanel}
								className="flex items-center gap-3 w-full mb-6 px-4 py-2.5 rounded-r-md text-left transition hover:bg-black/5 bg-black/[0.02] border-l-4 border-solid"
								style={{
									borderLeftColor: isTitleMode ? "#137ddb" : "rgba(0,0,0,0)",
								}}
							>
								<svg
									width="14"
									height="14"
									viewBox="0 0 24 24"
									fill="none"
									stroke="#64748b"
									strokeWidth="2"
									strokeLinecap="round"
									strokeLinejoin="round"
								>
									<circle cx="12" cy="12" r="10" />
									<line x1="12" y1="8" x2="12" y2="12" />
									<line x1="12" y1="16" x2="12.01" y2="16" />
								</svg>
								<span className="text-[14px] text-slate-500 dark:text-slate-400 flex-1">
									Visão Geral do Capítulo
								</span>
								{titleCount > 0 && (
									<span className="bg-brand text-white text-[11px] font-bold px-2 py-0.5 rounded-full min-w-[22px] text-center">
										{titleCount}
									</span>
								)}
								<svg
									width="13"
									height="13"
									viewBox="0 0 24 24"
									fill="none"
									stroke="#94a3b8"
									strokeWidth="2"
									strokeLinecap="round"
									strokeLinejoin="round"
								>
									<polyline points="9 18 15 12 9 6" />
								</svg>
							</button>
						)}

						<ChapterReader
							abbrev={book.abbrev}
							chapter={chapter}
							verses={verses}
							countMap={countMap}
							selectedVerse={selectedVerse}
							isTitleMode={isTitleMode}
							nowReadingVerse={
								audioOnThisChapter ? audioState.currentVerse : null
							}
							focusVerse={focusVerse}
							onSelectVerse={(verse) => {
								if (audioOnThisChapter && audioState.isPlaying) {
									seekToVerse(verse.verseNumber);
									// With the comments open they follow the verse too. openVersePanel
									// closes the panel on its own verse, so skip it in that case.
									const alreadyShown =
										selectedVerse?._id === verse._id && !isTitleMode;
									if (showSidebar && !alreadyShown) openVersePanel(verse);
									return;
								}
								openVersePanel(verse);
							}}
						/>

						<div className="mt-10 flex justify-between">
							{prevRef && prevHref && (
								<Link
									href={prevHref}
									className={buttonClass({
										variant: "surface",
										className: "text-sm px-4 py-2 border rounded-lg transition",
									})}
								>
									← {refLabel(prevRef, "Capítulo")}
								</Link>
							)}
							{nextRef && nextHref && (
								<Link
									href={nextHref}
									className={buttonClass({
										variant: "surface",
										className:
											"text-sm px-4 py-2 border rounded-lg transition ml-auto",
									})}
								>
									{refLabel(nextRef, "Capítulo")} →
								</Link>
							)}
						</div>
					</div>
				</main>

				{showSidebar && (
					<aside
						ref={sidebarRef2}
						data-testid="comments-sidebar"
						className="bc-reading fixed top-[calc(68px/var(--bc-text-scale,1))] left-0 right-0 bottom-0 md:inset-auto md:right-0 bg-white dark:bg-slate-900 md:border-l border-slate-200 dark:border-slate-700 z-30 flex flex-col md:w-[var(--bc-panel,420px)] md:top-[calc(68px/var(--bc-text-scale,1))] md:h-[calc((100vh-68px)/var(--bc-text-scale,1))]"
					>
						<div className="border-b border-slate-200 dark:border-slate-700 px-5 py-3.5 flex items-center gap-3">
							<div className="flex-1 min-w-0">
								<p className="text-[10px] font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
									Comentários
								</p>
								<div className="flex items-center gap-2 mt-0.5 min-w-0">
									<span className="text-[13px] font-semibold text-slate-700 dark:text-slate-200 truncate">
										{sidebarTitle}
									</span>
									{!notLoaded && (
										<span
											data-testid="panel-comment-count"
											className="bg-[rgba(19,125,219,0.09)] text-brand text-[11px] font-semibold rounded-[10px] min-w-[21px] h-[18.5px] inline-flex items-center justify-center px-[7px]"
										>
											{activeComments.length}
										</span>
									)}
								</div>
							</div>
							{selectedVerse &&
								!isTitleMode &&
								isVerseAudioAvailable(book.abbrev, chapter) && (
									<Button
										type="button"
										data-testid="verse-listen-button"
										aria-label={`Ouvir ${sidebarTitle}`}
										onClick={() =>
											playVerse(book.abbrev, chapter, selectedVerse.verseNumber)
										}
										variant="outline"
										className="flex items-center gap-[5px] h-[30.667px] px-[11px] border-[1.333px] rounded-md bg-transparent text-xs font-semibold whitespace-nowrap"
									>
										<svg
											width="11"
											height="11"
											viewBox="0 0 24 24"
											fill="currentColor"
											aria-hidden="true"
										>
											<polygon points="6 4 20 12 6 20 6 4" />
										</svg>
										Ouvir
									</Button>
								)}
							<Button
								type="button"
								onClick={() => {
									if (!user) {
										requireLogin();
										return;
									}
									if (composing) resetCompose();
									else setComposing(true);
								}}
								variant="outline"
								className="flex items-center gap-[5px] h-[30.667px] px-[11px] border-[1.333px] rounded-md bg-transparent text-xs font-semibold whitespace-nowrap"
							>
								<svg
									width="11"
									height="11"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									strokeWidth="2.5"
									strokeLinecap="round"
									strokeLinejoin="round"
								>
									<line x1="12" y1="5" x2="12" y2="19" />
									<line x1="5" y1="12" x2="19" y2="12" />
								</svg>
								Comentar
							</Button>
							<Button
								type="button"
								onClick={handleClose}
								aria-label="Fechar comentários"
								variant="ghost-muted"
								className="flex-shrink-0 flex items-center justify-center w-9 h-9 -mr-1.5 rounded-md transition"
							>
								<svg
									width="18"
									height="18"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									strokeWidth="2"
									strokeLinecap="round"
									strokeLinejoin="round"
								>
									<line x1="18" y1="6" x2="6" y2="18" />
									<line x1="6" y1="6" x2="18" y2="18" />
								</svg>
							</Button>
						</div>

						{reading && (
							<div
								data-testid="reading-group-chip"
								className="flex items-center gap-2 pl-5 pr-3.5 py-1.5 border-b border-slate-200 dark:border-slate-700 bg-brand-tint/30 dark:bg-brand-tint/20"
							>
								<p className="flex-1 min-w-0 break-words text-[13px] text-slate-700 dark:text-slate-200">
									Lendo com <strong>{reading.name}</strong>
								</p>
								<Button
									type="button"
									data-testid="reading-group-off"
									aria-label={`Parar de ler com ${reading.name}`}
									onClick={() => community.setActive(null)}
									variant="ghost-muted"
									className="flex-shrink-0 flex items-center justify-center w-9 h-9 rounded-md transition"
								>
									<CloseIcon size={16} />
								</Button>
							</div>
						)}

						<div
							ref={commentListRef}
							tabIndex={-1}
							role="region"
							aria-label="Lista de comentários"
							className="flex-1 overflow-y-auto"
						>
							{!composing &&
								!isTitleMode &&
								selectedVerse &&
								referencedVerse === selectedVerse.verseNumber && (
									<VerseQuote
										verse={selectedVerse}
										className="md:hidden mt-4 mx-6"
										testId="referenced-verse"
									/>
								)}
							{composing && (
								<div className="px-6 pt-4 pb-5">
									{/* Composer card */}
									<div className="bc-card bg-white dark:bg-slate-900 border border-[#d1d9e8] dark:border-slate-700 rounded-[10px] shadow-[0px_4px_20px_0px_rgba(19,125,219,0.10)] overflow-hidden">
										{/* Header bar: "Comentando em Ref [Alterar]" */}
										<div className="bg-[rgba(26,54,93,0.04)] dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex items-center px-4 pt-[11px] pb-[10px] gap-1 min-h-[41.167px]">
											<svg
												width="13"
												height="13"
												viewBox="0 0 24 24"
												fill="none"
												stroke="#64748b"
												strokeWidth="2"
												strokeLinecap="round"
												strokeLinejoin="round"
												className="flex-shrink-0"
											>
												<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
												<path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
											</svg>
											<span className="font-normal text-xs text-slate-500 dark:text-slate-400 ml-1.5">
												Comentando em
											</span>
											<span className="font-bold text-xs text-slate-800 dark:text-slate-100 ml-1">
												{sidebarTitle}
											</span>
											{selectedVerse && !isTitleMode && (
												<button
													type="button"
													onClick={() => openVersePanel(selectedVerse)}
													className="font-medium text-[11px] text-teal-700 dark:text-teal-300 bg-transparent border-none ml-2 underline"
												>
													Alterar
												</button>
											)}
										</div>

										{/* Verse quote */}
										{selectedVerse && !isTitleMode && (
											<VerseQuote verse={selectedVerse} className="mt-3 mx-4" />
										)}

										{/* Type CategoryCards */}
										<div className="pt-3 px-4">
											<div className="grid grid-cols-2 gap-1.5">
												{TAG_ORDER.map((tag) => {
													const meta = TAG_META[tag];
													const active = composeTags[tag];
													return (
														<button
															key={tag}
															type="button"
															onClick={() =>
																setComposeTags((prev) => ({
																	...prev,
																	[tag]: !prev[tag],
																}))
															}
															aria-pressed={active}
															// `bc-category`: how the dark theme draws it (globals.css).
															className="bc-category flex items-center gap-2 h-[41.5px] px-[14px] rounded-[7px] border-2 border-solid"
															data-selected={active || undefined}
															style={
																{
																	borderColor: active ? meta.border : "#e2e8f0",
																	background: active ? meta.bg : "transparent",
																	"--bc-category": meta.color,
																} as React.CSSProperties
															}
														>
															<span
																className="bc-category-icon flex-shrink-0 inline-flex"
																style={{ color: meta.color }}
															>
																<TagIcon
																	name={meta.icon}
																	width={16}
																	height={16}
																/>
															</span>
															<span
																className="bc-category-label bc-tag font-normal text-[13px]"
																style={
																	{
																		color: active ? meta.color : "#64748b",
																		"--bc-tag": active ? meta.color : "#64748b",
																	} as React.CSSProperties
																}
															>
																{meta.label}
															</span>
														</button>
													);
												})}
											</div>
										</div>

										{/* Textarea */}
										<div className="pt-3 px-4 overflow-hidden">
											<form onSubmit={handleCompose}>
												<textarea
													ref={composeRef}
													data-testid="comment-composer-textarea"
													value={composeText}
													onChange={(e) => {
														let val = e.target.value;
														if (val.slice(-2) === "  ") val = val.slice(0, -1);
														setComposeText(val);
													}}
													placeholder="Escreva seu comentário aqui…"
													rows={6}
													className="w-full border-none outline-none resize-y min-h-[150px] max-h-[60vh] text-[14px] text-[rgba(26,26,26,0.85)] dark:text-slate-100 leading-[25.2px] bg-transparent box-border"
												/>
												<InsertSourceButton
													textareaRef={composeRef}
													onInsert={setComposeText}
												/>
												{/* Footer */}
												<div className="border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 pt-3 pb-4 mt-1 max-md:flex-wrap max-md:justify-end">
													<Button
														type="button"
														onClick={resetCompose}
														variant="muted"
														className="font-medium text-[13px] bg-transparent border-none"
													>
														Cancelar
													</Button>
													{(() => {
														const { shown, target, tooShort, tooLong } =
															composeLength;
														// Color encodes the state at a glance — amber while
														// the user can't yet publish, red when over the cap.
														const color = tooLong
															? "text-red-500 dark:text-red-400"
															: tooShort
																? "text-amber-500 dark:text-amber-400"
																: "text-slate-400 dark:text-slate-500";
														return (
															<span
																className={`ml-auto mr-3 text-[11px] font-medium ${color}`}
															>
																{shown}/{target} caracteres
															</span>
														);
													})()}
													<Button
														type="submit"
														disabled={
															composeLength.tooShort ||
															composeLength.tooLong ||
															composeSubmitting
														}
														variant="primary"
														className="h-9 px-4 rounded-[7px] border-none font-semibold text-[13px] whitespace-nowrap disabled:cursor-default disabled:bg-slate-100 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
													>
														{composeSubmitting
															? "Publicando…"
															: "Publicar comentário"}
													</Button>
												</div>
											</form>
										</div>
									</div>
								</div>
							)}

							{loadingComments ? (
								<div className="flex justify-center py-12">
									<div className="w-6 h-6 border-2 border-[#137ddb] border-t-transparent rounded-full animate-spin" />
								</div>
							) : notLoaded && !composing ? (
								<div className="text-center py-12 px-6">
									<p className="text-slate-500 dark:text-slate-400 text-sm">
										Não foi possível carregar os comentários.
									</p>
									<Button
										type="button"
										onClick={reloadList}
										variant="link"
										className="mt-4 text-[13px]"
									>
										Tentar de novo
									</Button>
								</div>
							) : activeComments.length === 0 && !composing ? (
								<div className="text-center py-12 px-6">
									<p className="text-slate-400 dark:text-slate-500 text-sm">
										Nenhum comentário ainda.
									</p>
									<p className="text-slate-300 dark:text-slate-600 text-xs mt-1">
										Seja o primeiro a comentar!
									</p>
									<Button
										type="button"
										onClick={() => {
											if (!user) {
												requireLogin();
												return;
											}
											setComposing(true);
										}}
										variant="link"
										className="mt-4 text-[13px]"
									>
										Escrever comentário
									</Button>
								</div>
							) : (
								<div className="px-6 py-6 space-y-[12px]">
									{split?.group.length === 0 && split.others.length > 0 && (
										<p className="text-[13px] text-slate-500 dark:text-slate-400">
											{isTitleMode
												? "Ninguém do grupo comentou a visão geral deste capítulo ainda."
												: "Ninguém do grupo comentou este versículo ainda."}
										</p>
									)}
									{rows.map((comment) => {
										if (!comment) {
											return (
												<h3
													key="others-heading"
													className="pt-2 text-[11px] font-bold tracking-widest uppercase text-slate-400 dark:text-slate-500"
												>
													De outras pessoas
												</h3>
											);
										}
										const meta = getTagMetaOrNeutral(comment.tags);
										const isOwner =
											Boolean(user) && comment.username === user?.username;

										if (editingComment?._id === comment._id) {
											return (
												<div
													key={comment._id}
													className="bc-card bg-white dark:bg-slate-900 rounded-xl border border-[#e2e8f0] dark:border-slate-700 p-4"
												>
													<p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wide mb-2">
														Editando
													</p>
													<div className="grid grid-cols-2 gap-2 mb-3">
														{TAG_ORDER.map((tag) => {
															const tm = TAG_META[tag];
															const active = editTags[tag];
															return (
																<button
																	key={tag}
																	type="button"
																	onClick={() =>
																		setEditTags((prev) => ({
																			...prev,
																			[tag]: !prev[tag],
																		}))
																	}
																	aria-pressed={active}
																	className="bc-category bc-tag flex items-center gap-2 px-3 py-2 rounded-lg border text-[13px] font-medium transition"
																	data-selected={active || undefined}
																	style={
																		{
																			borderColor: active
																				? tm.border
																				: "#e2e8f0",
																			background: active
																				? tm.bg
																				: "var(--bc-card, white)",
																			color: active ? tm.color : "#64748b",
																			"--bc-tag": active ? tm.color : "#64748b",
																			"--bc-category": tm.color,
																		} as React.CSSProperties
																	}
																>
																	<span
																		className="bc-category-dot w-2 h-2 rounded-full flex-shrink-0"
																		style={{ background: tm.border }}
																	/>
																	<span className="bc-category-label">
																		{tm.label}
																	</span>
																</button>
															);
														})}
													</div>
													<form onSubmit={handleEditSave}>
														<textarea
															ref={editRef}
															value={editText}
															onChange={(e) => setEditText(e.target.value)}
															rows={5}
															className="w-full border border-[#e2e8f0] dark:border-slate-700 rounded-lg px-3 py-2 text-[14px] text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 resize-y min-h-[120px] max-h-[60vh] focus:outline-none focus:ring-2 focus:ring-[#137ddb]/30 focus:border-[#137ddb] transition"
														/>
														<InsertSourceButton
															textareaRef={editRef}
															onInsert={setEditText}
														/>
														<div className="flex items-center gap-2 mt-2 justify-end">
															{(() => {
																const { shown, target, tooShort, tooLong } =
																	editLength;
																const color = tooLong
																	? "text-red-500 dark:text-red-400"
																	: tooShort
																		? "text-amber-500 dark:text-amber-400"
																		: "text-slate-400 dark:text-slate-500";
																return (
																	<span
																		className={`mr-auto text-[11px] font-medium ${color}`}
																	>
																		{shown}/{target} caracteres
																	</span>
																);
															})()}
															<Button
																type="button"
																onClick={() => setEditingComment(null)}
																variant="muted"
																className="text-[13px]"
															>
																Cancelar
															</Button>
															<Button
																type="submit"
																disabled={
																	editLength.tooShort || editLength.tooLong
																}
																variant="primary"
																className="text-[13px] font-semibold px-3 py-1.5 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
															>
																Salvar
															</Button>
														</div>
													</form>
												</div>
											);
										}

										const borderColor = meta.border;
										return (
											<div
												key={comment._id}
												data-comment-id={comment._id}
												className={`bc-card bg-white dark:bg-slate-900 border-l-4 border border-solid rounded-r-lg overflow-visible shadow-[0px_1px_4px_0px_rgba(0,0,0,0.06)] ${
													arrivedAt === comment._id
														? "ring-2 ring-inset ring-brand"
														: ""
												}`}
												style={{ borderColor }}
											>
												{/* Header row: category pills + username + date.
                            No fixed height — with 2+ categories the pills
                            wrap to a second line; a locked h-9 used to clip
                            them into the paragraph below ("rente ao texto").
                            items-start keeps the username aligned to the
                            first pill row. */}
												<div className="flex items-start gap-2 pt-4 pb-1.5 px-[18px]">
													{/* All categories as colored pills, ordered most
                              personal → most studied; empty → "Comentário". */}
													<TagBadges
														tags={comment.tags}
														size="md"
														className="min-w-0"
													/>
													{/* Username — linkar para o perfil público */}
													<span className="font-semibold text-[13px] text-slate-800 dark:text-slate-100 ml-auto shrink-0 pt-0.5 whitespace-nowrap inline-flex items-center gap-1">
														<Link
															href={`/u/${comment.username}`}
															className="hover:underline"
														>
															{comment.username}
														</Link>
														<VerifiedBadge
															verified={comment.authorEmailVerified}
															size="xs"
														/>
														{comment.verified && (
															<span
																className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300"
																title={
																	comment.verifiedBy
																		? `Verificado por @${comment.verifiedBy}`
																		: "Verificado por moderador"
																}
																aria-label={
																	comment.verifiedBy
																		? `Verificado por @${comment.verifiedBy}`
																		: "Verificado por moderador"
																}
															>
																<svg
																	width="10"
																	height="10"
																	viewBox="0 0 24 24"
																	fill="none"
																	stroke="currentColor"
																	strokeWidth="3"
																	strokeLinecap="round"
																	strokeLinejoin="round"
																	aria-hidden="true"
																>
																	<polyline points="20 6 9 17 4 12" />
																</svg>
															</span>
														)}
													</span>
													{/* Date */}
													<span className="font-normal text-xs text-slate-400 dark:text-slate-500 ml-3 whitespace-nowrap">
														{dateFormat(comment.createdAt)}
													</span>
												</div>

												{split && comment.fromGroup && (
													<div className="pt-2 px-[18px]">
														<span
															data-testid="from-group-badge"
															className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-tint/30 dark:bg-brand-tint/20 text-accent text-[11px] font-semibold"
														>
															<svg
																width="10"
																height="10"
																viewBox="0 0 24 24"
																fill="none"
																stroke="currentColor"
																strokeWidth="2.5"
																strokeLinecap="round"
																strokeLinejoin="round"
																aria-hidden="true"
															>
																<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
																<circle cx="9" cy="7" r="4" />
															</svg>
															do grupo
														</span>
													</div>
												)}

												{/* Paragraph */}
												<div className="pt-2.5 px-[18px]">
													<p className="bc-text font-normal text-[14px] text-gray-700 dark:text-gray-300 leading-[25.2px] m-0 whitespace-pre-wrap">
														<CommentText
															text={comment.text}
															bookReference={comment.bookReference}
															onReference={followReference}
														/>
													</p>
												</div>

												{/* Footer actions */}
												<div className="border-t border-[#f7fafc] dark:border-slate-800 mt-3 mx-[18px] flex items-center h-[50.667px]">
													{/* Útil button */}
													<Button
														type="button"
														onClick={() => handleLike(comment._id)}
														title="Útil"
														variant="muted"
														className="flex items-center gap-[5px] px-2 h-[26px] rounded-[5px] border-none bg-transparent font-medium text-xs whitespace-nowrap"
													>
														<svg
															width="13"
															height="13"
															viewBox="0 0 24 24"
															fill={comment.likedByMe ? "currentColor" : "none"}
															stroke="currentColor"
															strokeWidth="2"
															strokeLinecap="round"
															strokeLinejoin="round"
														>
															<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
														</svg>
														<span className="sr-only sm:not-sr-only sm:whitespace-nowrap">
															Útil ·{" "}
														</span>
														{comment.likeCount}
													</Button>

													{/* Contribuir button */}
													<Button
														type="button"
														onClick={() => handleDiscussion(comment._id)}
														data-testid="comment-discuss"
														variant="muted"
														className="flex items-center gap-[5px] px-2 h-[26px] rounded-[5px] border-none bg-transparent font-medium text-xs whitespace-nowrap ml-0.5"
														title="Contribuir"
													>
														<svg
															width="13"
															height="13"
															viewBox="0 0 24 24"
															fill="none"
															stroke="currentColor"
															strokeWidth="2"
															strokeLinecap="round"
															strokeLinejoin="round"
														>
															<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
														</svg>
														<span className="sr-only sm:not-sr-only sm:whitespace-nowrap">
															Contribuir ·{" "}
														</span>
														{comment.discussionCount ?? 0}
													</Button>

													{/* Share as image card (Pinterest-like) */}
													<ShareCommentButton
														commentId={comment._id}
														text={comment.text}
														username={comment.username}
														reference={comment.bookReference}
													/>

													{/* Management actions live behind a kebab “⋯” menu so the
													    footer row no longer crowds (esp. for mods who also get the
													    verify toggle). Only rendered when the viewer has at least one
													    action — i.e. logged in (a non-owner always has Reportar). */}
													{Boolean(user) && (
														<div className="ml-auto relative">
															<Button
																type="button"
																onClick={(e) => {
																	if (openMenuId === comment._id) {
																		setOpenMenuId(null);
																		return;
																	}
																	// Flip the menu upward when it wouldn't fit below the
																	// trigger — e.g. the last comment in the sidebar, where
																	// there's no room to scroll down to reach the items.
																	const rect =
																		e.currentTarget.getBoundingClientRect();
																	const MENU_HEIGHT_ESTIMATE = 180;
																	const spaceBelow =
																		window.innerHeight - rect.bottom;
																	setMenuOpensUp(
																		spaceBelow < MENU_HEIGHT_ESTIMATE &&
																			rect.top > spaceBelow,
																	);
																	setOpenMenuId(comment._id);
																}}
																data-testid={`comment-menu-${comment._id}`}
																aria-label="Mais ações"
																aria-haspopup="menu"
																aria-expanded={openMenuId === comment._id}
																variant="muted"
																className="flex items-center justify-center w-7 h-7 rounded-[5px] border-none bg-transparent transition-colors"
															>
																<svg
																	width="16"
																	height="16"
																	viewBox="0 0 24 24"
																	fill="currentColor"
																	aria-hidden="true"
																>
																	<circle cx="12" cy="5" r="1.6" />
																	<circle cx="12" cy="12" r="1.6" />
																	<circle cx="12" cy="19" r="1.6" />
																</svg>
															</Button>
															{openMenuId === comment._id && (
																<>
																	{/* Backdrop closes the menu on outside click. */}
																	<button
																		type="button"
																		aria-hidden="true"
																		tabIndex={-1}
																		onClick={() => setOpenMenuId(null)}
																		className="fixed inset-0 z-10 cursor-default border-none bg-transparent"
																	/>
																	<div
																		role="menu"
																		className={`absolute right-0 min-w-[10rem] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg z-20 py-1 ${menuOpensUp ? "bottom-full mb-1" : "top-full mt-1"}`}
																	>
																		{user?.moderator && (
																			<button
																				type="button"
																				role="menuitem"
																				onClick={() => {
																					setOpenMenuId(null);
																					handleToggleVerified(
																						comment._id,
																						!comment.verified,
																						comment.text,
																					);
																				}}
																				data-testid={`mod-verify-${comment._id}`}
																				data-verified={
																					comment.verified ? "true" : "false"
																				}
																				className="flex w-full items-center gap-2 text-left px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border-none bg-transparent"
																			>
																				<svg
																					width="14"
																					height="14"
																					viewBox="0 0 24 24"
																					fill="none"
																					stroke="currentColor"
																					strokeWidth="2"
																					strokeLinecap="round"
																					strokeLinejoin="round"
																					aria-hidden="true"
																					className="shrink-0"
																				>
																					<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
																					<polyline points="22 4 12 14.01 9 11.01" />
																				</svg>
																				<span>
																					{comment.verified
																						? "Remover verificação"
																						: "Verificar"}
																				</span>
																			</button>
																		)}
																		{isOwner ? (
																			<>
																				<button
																					type="button"
																					role="menuitem"
																					onClick={() => {
																						setOpenMenuId(null);
																						startEdit(comment);
																					}}
																					className="flex w-full items-center gap-2 text-left px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border-none bg-transparent"
																				>
																					<svg
																						width="14"
																						height="14"
																						viewBox="0 0 24 24"
																						fill="none"
																						stroke="currentColor"
																						strokeWidth="2"
																						strokeLinecap="round"
																						strokeLinejoin="round"
																						aria-hidden="true"
																						className="shrink-0"
																					>
																						<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
																						<path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
																					</svg>
																					<span>Editar</span>
																				</button>
																				<button
																					type="button"
																					role="menuitem"
																					data-testid={`delete-${comment._id}`}
																					onClick={() => {
																						setOpenMenuId(null);
																						handleDelete(comment._id);
																					}}
																					className="flex w-full items-center gap-2 text-left px-3 py-2 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border-none bg-transparent"
																				>
																					<svg
																						width="14"
																						height="14"
																						viewBox="0 0 24 24"
																						fill="none"
																						stroke="currentColor"
																						strokeWidth="2"
																						strokeLinecap="round"
																						strokeLinejoin="round"
																						aria-hidden="true"
																						className="shrink-0"
																					>
																						<polyline points="3 6 5 6 21 6" />
																						<path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
																					</svg>
																					<span>Excluir</span>
																				</button>
																			</>
																		) : (
																			<button
																				type="button"
																				role="menuitem"
																				data-testid={`report-${comment._id}`}
																				onClick={() => {
																					setOpenMenuId(null);
																					handleReport(comment._id);
																				}}
																				className="flex w-full items-center gap-2 text-left px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border-none bg-transparent"
																			>
																				<svg
																					width="14"
																					height="14"
																					viewBox="0 0 24 24"
																					fill="none"
																					stroke="currentColor"
																					strokeWidth="2"
																					strokeLinecap="round"
																					strokeLinejoin="round"
																					aria-hidden="true"
																					className="shrink-0"
																				>
																					<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
																					<line x1="4" y1="22" x2="4" y2="15" />
																				</svg>
																				<span>Reportar</span>
																			</button>
																		)}
																	</div>
																</>
															)}
														</div>
													)}
												</div>
											</div>
										);
									})}
								</div>
							)}

							{selectedVerse && !isTitleMode && (
								<CitedInSection
									key={selectedVerse._id}
									abbrev={book.abbrev}
									chapter={chapter}
									verse={selectedVerse.verseNumber}
									hidden={loadingComments}
									// The audio player is fixed over the bottom of the panel.
									className={
										audioElsewhere
											? "mb-28"
											: audioState.status !== "idle"
												? "mb-16"
												: ""
									}
									onOpen={followCitation}
								/>
							)}
						</div>
					</aside>
				)}
			</div>

			{showTutorial && (
				<Tutorial
					steps={CHAPTER_TUTORIAL}
					onFinished={() => {
						setManualTour(false);
						tutorial.markCompleted();
						// Strip ?tour=1 so a refresh after dismiss doesn't reopen it.
						if (forceTour && typeof window !== "undefined") {
							const url = new URL(window.location.href);
							url.searchParams.delete("tour");
							window.history.replaceState(null, "", url.toString());
						}
					}}
				/>
			)}
		</div>
	);
}
