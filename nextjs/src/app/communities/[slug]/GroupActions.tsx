"use client";

import type { MouseEvent, ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonClass } from "@/components/Button";
import { rememberReadIntent, useReadWithGroup } from "./useReadWithGroup";

// Across a phone, beside the name from `md` up.
const COLUMN = "flex flex-col items-stretch sm:items-start md:items-stretch";
// Under its button: centred on a phone and in the column beside the name.
const CENTRED = "text-center sm:text-left md:text-center";
const HINT = `text-xs text-muted ${CENTRED}`;
const MAIN = "inline-flex items-center justify-center gap-2 transition";
const SECOND = "border transition disabled:opacity-60";
/** For leaving: there to be found, not to be pressed by mistake. */
const QUIET =
	"py-2 -my-1 text-[13px] underline underline-offset-2 disabled:opacity-60";

/** The main button for a visitor: signing in, then back here and reading. */
function SignInToRead({ slug }: { slug: string }) {
	const router = useRouter();

	// As in AuthMenu: the address stays a bare /login, so that search engines
	// see one, and the page to return to is added on a plain left click.
	function handleClick(event: MouseEvent) {
		rememberReadIntent(slug);
		const modified =
			event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
		if (event.button !== 0 || modified) return;
		event.preventDefault();
		const back = encodeURIComponent(`/communities/${slug}`);
		router.push(`/login?callbackUrl=${back}`);
	}

	return (
		<Link
			href="/login"
			rel="nofollow"
			data-testid="read-with-group-login"
			onClick={handleClick}
			className={buttonClass({
				variant: "primary",
				size: "md",
				className: MAIN,
			})}
		>
			Entrar para ler com este grupo
		</Link>
	);
}

function ReadButton({
	reader,
}: {
	reader: ReturnType<typeof useReadWithGroup>;
}) {
	const { reading, busy, start, stop } = reader;
	return (
		<Button
			type="button"
			data-testid="read-with-group"
			title={reading ? "Parar de ler com este grupo" : undefined}
			onClick={reading ? stop : start}
			disabled={busy}
			variant={reading ? "soft" : "primary"}
			size="md"
			className={`${MAIN} border disabled:opacity-60`}
		>
			{reading && (
				<svg
					width="14"
					height="14"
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
			)}
			{reading ? "Lendo com este grupo" : "Ler com este grupo"}
		</Button>
	);
}

interface Membership {
	status: "none" | "pending" | "approved";
	/** The server's words when a request waits for a confirmed e-mail. */
	needsEmail: string;
	busy: boolean;
	onJoin: () => void;
	onCancel: () => void;
	onLeave: () => void;
}

/** Taking part is apart from reading: it is about one's own comments. */
function MembershipLine({
	status,
	needsEmail,
	busy,
	onJoin,
	onCancel,
	onLeave,
}: Membership) {
	return (
		<div
			data-testid="community-membership-toggle"
			data-status={status}
			className={`${COLUMN} gap-1`}
		>
			{status === "pending" && (
				<p
					className={`text-sm font-semibold text-amber-700 dark:text-amber-300 ${CENTRED}`}
				>
					Pedido enviado
				</p>
			)}
			{status === "none" && (
				<Button
					type="button"
					onClick={onJoin}
					disabled={busy}
					variant="secondary-accent"
					size="md"
					className={SECOND}
				>
					Pedir para participar
				</Button>
			)}
			{status === "pending" && (
				<Button
					type="button"
					onClick={onCancel}
					disabled={busy}
					variant="subtle-danger"
					size="md"
					className={SECOND}
				>
					Cancelar pedido
				</Button>
			)}
			{status === "approved" && (
				<Button
					type="button"
					onClick={onLeave}
					disabled={busy}
					variant="muted"
					className={QUIET}
				>
					Sair do grupo
				</Button>
			)}
			{status === "none" && needsEmail && (
				<p
					role="alert"
					data-testid="join-needs-email"
					className={`text-sm text-amber-700 dark:text-amber-300 ${CENTRED}`}
				>
					{needsEmail}{" "}
					<Link
						href="/profile?verify=1"
						className="font-semibold underline underline-offset-2 whitespace-nowrap"
					>
						Verificar agora
					</Link>
				</p>
			)}
			{status === "none" && (
				<p className={HINT}>
					Para os seus comentários contarem para o grupo, inclusive os que você
					já escreveu. Qualquer pessoa pode ver, na página do grupo, que são
					seus.
				</p>
			)}
		</div>
	);
}

/** What a person can do with a group, in one column. */
export function GroupActions({
	slug,
	signedIn,
	isCreator,
	reader,
	membership,
	children,
}: {
	slug: string;
	signedIn: boolean;
	isCreator: boolean;
	reader: ReturnType<typeof useReadWithGroup>;
	membership: Membership;
	/** The leader's way into the tools. */
	children?: ReactNode;
}) {
	const canTakeOffList =
		reader.following && !isCreator && membership.status !== "approved";
	return (
		<div
			data-testid="community-actions"
			className={`${COLUMN} gap-3 mt-4 sm:pt-4 sm:border-t sm:border-slate-100 sm:dark:border-slate-800 md:w-[250px] md:shrink-0 md:mt-0 md:pt-0 md:border-t-0`}
		>
			<div className={`${COLUMN} gap-1`}>
				{signedIn ? (
					<ReadButton reader={reader} />
				) : (
					<SignInToRead slug={slug} />
				)}
				{!reader.reading && (
					<p className={HINT}>
						As notas do grupo aparecem primeiro em cada capítulo.
					</p>
				)}
			</div>
			{children}
			{signedIn && !isCreator && <MembershipLine {...membership} />}
			{signedIn && canTakeOffList && (
				<Button
					type="button"
					data-testid="leave-my-groups"
					onClick={reader.removeFromList}
					disabled={reader.busy}
					variant="muted"
					className="py-2 -my-1 sm:self-start md:self-center text-xs underline underline-offset-2"
				>
					Tirar dos meus grupos
				</Button>
			)}
		</div>
	);
}
