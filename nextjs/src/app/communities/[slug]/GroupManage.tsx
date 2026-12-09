"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/Button";
import { useConfirm } from "@/contexts/ConfirmContext";
import { useNotification } from "@/contexts/NotificationContext";
import { communityService } from "@/services/communities";
import { PersonName, roleLabel } from "./PersonName";
import type { Person, usePeople } from "./usePeople";
import type { useRequests } from "./useRequests";

const CARD =
	"bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 md:p-5";
const TITLE =
	"font-lora text-[15px] font-bold text-slate-800 dark:text-slate-100 mb-2.5";
const ROW =
	"flex flex-wrap items-center justify-between gap-3 py-3 text-[13px] border-b border-slate-100 dark:border-slate-800 last:border-0";
/** Taller on a phone, where a finger presses them. */
const SMALL = "min-h-9 sm:min-h-0 disabled:opacity-60";
const FILTER =
	"w-full mb-1 px-3 py-2 rounded-lg text-sm border border-slate-200 dark:border-slate-700 bg-transparent text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand/30";

/** A short list narrowed by the username typed above it. */
function FilteredList<Row extends { username: string | null }>({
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

function Requests({ requests }: { requests: ReturnType<typeof useRequests> }) {
	return (
		<section data-testid="community-moderation" className={CARD}>
			<h3 className={TITLE}>Pedidos para participar</h3>
			<FilteredList
				rows={requests.pending}
				label="Filtrar solicitações pendentes"
				testId="community-pending-filter"
				empty="Nenhuma solicitação pendente."
			>
				{(request) => (
					<li
						key={request.userId}
						data-testid={`pending-request-${request.userId}`}
						className={ROW}
					>
						<PersonName username={request.username} />
						<div className="flex gap-2">
							<Button
								type="button"
								onClick={() => requests.approve(request.userId)}
								disabled={requests.saving}
								data-testid={`approve-${request.userId}`}
								variant="primary"
								size="sm"
								className={SMALL}
							>
								Aprovar
							</Button>
							<Button
								type="button"
								onClick={() => requests.reject(request.userId)}
								disabled={requests.saving}
								data-testid={`reject-${request.userId}`}
								variant="subtle-danger"
								size="sm"
								className={`border ${SMALL}`}
							>
								Recusar
							</Button>
						</div>
					</li>
				)}
			</FilteredList>
		</section>
	);
}

/** The creator chooses who helps to lead. Their own role does not change. */
function Roles({ members }: { members: ReturnType<typeof usePeople> }) {
	const toggle = (person: Person) => {
		const helps = person.role === "moderator";
		return (
			<Button
				type="button"
				onClick={() => members.toggleModerator(person)}
				disabled={members.saving}
				data-testid={`toggle-mod-${person.userId}`}
				variant={helps ? "subtle-danger" : "secondary-accent"}
				size="sm"
				// Stays at the right edge when it needs a line of its own.
				className={`ml-auto border transition ${SMALL}`}
			>
				{helps ? "Remover moderador" : "Tornar moderador"}
			</Button>
		);
	};
	return (
		<section className={CARD}>
			<h3 className={TITLE}>Pessoas</h3>
			<FilteredList
				rows={members.people}
				label="Filtrar membros"
				testId="community-members-filter"
				empty={
					members.loading ? "Carregando…" : "Não foi possível carregar a lista."
				}
			>
				{(person) => (
					<li key={person.userId} className={ROW}>
						<span className="flex items-center gap-2.5 min-w-0">
							<PersonName
								username={person.username}
								verified={person.emailVerified}
							/>
							<span className="shrink-0 text-xs text-muted">
								{roleLabel(person)}
							</span>
						</span>
						{!person.isCreator && toggle(person)}
					</li>
				)}
			</FilteredList>
		</section>
	);
}

function DeleteGroup({
	slug,
	name,
	onDeleted,
}: {
	slug: string;
	name: string;
	onDeleted: () => void;
}) {
	const { handleNotification } = useNotification();
	const confirm = useConfirm();
	const router = useRouter();
	const [busy, setBusy] = useState(false);

	async function remove() {
		if (busy) return;
		const ok = await confirm({
			title: `Excluir o grupo "${name}"?`,
			description:
				"Não dá para desfazer. A página e a lista de participantes são apagadas. Os comentários continuam nos versículos, mas deixam de aparecer primeiro para quem lê com o grupo.",
			confirmLabel: "Excluir grupo",
			variant: "danger",
		});
		if (!ok) return;
		setBusy(true);
		try {
			await communityService.delete(slug);
			onDeleted();
			handleNotification("success", "Grupo excluído.");
			router.push("/communities");
		} catch {
			handleNotification("error", "Não foi possível excluir o grupo.");
			setBusy(false);
		}
	}

	return (
		<section
			data-testid="community-danger-zone"
			className="border border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20 rounded-xl p-3.5 md:p-5"
		>
			<h3 className="font-lora text-[15px] font-bold text-red-700 dark:text-red-300 mb-1">
				Zona de risco
			</h3>
			<p className="text-sm text-slate-700 dark:text-slate-200 mb-3">
				Excluir este grupo apaga a página, os pedidos de entrada e a lista de
				participantes. Os comentários continuam nos versículos.
			</p>
			<Button
				type="button"
				onClick={remove}
				disabled={busy}
				data-testid="community-delete"
				variant="danger-outline"
				size="md"
				className="border transition disabled:opacity-60"
			>
				Excluir grupo
			</Button>
		</section>
	);
}

/** The tools of who leads a group, in the place of its notes and people. */
export function GroupManage({
	slug,
	name,
	isCreator,
	requests,
	members,
	onDeleted,
	onClose,
}: {
	slug: string;
	name: string;
	isCreator: boolean;
	requests: ReturnType<typeof useRequests>;
	members: ReturnType<typeof usePeople>;
	onDeleted: () => void;
	onClose: () => void;
}) {
	return (
		<section
			data-testid="community-manage-panel"
			aria-labelledby="group-manage-title"
			className="flex flex-col gap-3"
		>
			<div className="flex items-center justify-between gap-3">
				<h2
					id="group-manage-title"
					className="font-lora text-[17px] font-bold text-slate-800 dark:text-slate-100"
				>
					Gerenciar o grupo
				</h2>
				<Button
					type="button"
					onClick={onClose}
					variant="secondary"
					size="sm"
					className={`border bg-white dark:bg-slate-900 transition ${SMALL}`}
				>
					Fechar
				</Button>
			</div>
			<Requests requests={requests} />
			{isCreator && (
				<>
					<Roles members={members} />
					<DeleteGroup slug={slug} name={name} onDeleted={onDeleted} />
				</>
			)}
		</section>
	);
}
