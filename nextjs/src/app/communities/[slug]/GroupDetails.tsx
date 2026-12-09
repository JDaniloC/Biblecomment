"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/Button";
import { useConfirm } from "@/contexts/ConfirmContext";
import { useNotification } from "@/contexts/NotificationContext";
import type { PublicCommunity } from "@/lib/public-community";
import { communityService } from "@/services/communities";
import { ManageCard, useKeyboardReturn } from "./manage-parts";

const LABEL = "text-sm font-medium text-slate-700 dark:text-slate-200";
const FIELD =
	"mt-1 w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand/30";

type Details = Pick<PublicCommunity, "name" | "description">;

/**
 * What has been typed in "Dados do grupo" and not saved. The page holds it, so
 * that closing the panel loses nothing; a field not typed in follows the group.
 */
export function useDetailsDraft() {
	const [typed, setTyped] = useState<Partial<Details>>({});
	return {
		typed,
		write: (change: Partial<Details>) =>
			setTyped((before) => ({ ...before, ...change })),
		clear: () => setTyped({}),
	};
}

/** The name and description of the group. Its address does not change. */
function DetailsForm({
	community,
	draft,
	onSaved,
}: {
	community: PublicCommunity;
	draft: ReturnType<typeof useDetailsDraft>;
	onSaved: (saved: PublicCommunity) => void;
}) {
	const { handleNotification } = useNotification();
	const name = draft.typed.name ?? community.name;
	const description = draft.typed.description ?? community.description;
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const keep = useKeyboardReturn(saving, "dados");

	async function save(event: FormEvent) {
		event.preventDefault();
		if (saving) return;
		const details = { name: name.trim(), description: description.trim() };
		if (details.name.length < 2) {
			setError("O nome precisa ter pelo menos 2 letras.");
			return;
		}
		setSaving(true);
		setError("");
		try {
			const saved = await communityService.update(community.slug, details);
			draft.clear();
			onSaved(saved);
			handleNotification("success", "Grupo atualizado.");
		} catch {
			setError("Não foi possível salvar. Tente de novo.");
		} finally {
			setSaving(false);
		}
	}

	return (
		<form onSubmit={save} noValidate className="flex flex-col gap-3">
			<label className="block">
				<span className={LABEL}>Nome</span>
				<input
					type="text"
					maxLength={60}
					value={name}
					readOnly={saving}
					onChange={(event) => draft.write({ name: event.target.value })}
					data-testid="community-edit-name"
					className={FIELD}
				/>
			</label>
			<label className="block">
				<span className={LABEL}>Descrição</span>
				<textarea
					maxLength={500}
					rows={3}
					value={description}
					readOnly={saving}
					onChange={(event) => draft.write({ description: event.target.value })}
					data-testid="community-edit-description"
					className={FIELD}
				/>
			</label>
			<p className="text-xs text-muted">O endereço do grupo não muda.</p>
			{error && (
				<p role="alert" className="text-sm text-red-600 dark:text-red-400">
					{error}
				</p>
			)}
			<Button
				type="submit"
				disabled={saving}
				onClick={keep}
				variant="primary"
				size="md"
				className="self-start transition disabled:opacity-60"
			>
				Salvar
			</Button>
		</form>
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
	const keep = useKeyboardReturn(busy, "dados");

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
			// In the place of this page, so that Back does not lead to a group
			// that is gone; and with the list asked for again.
			router.replace("/communities");
			router.refresh();
		} catch {
			handleNotification("error", "Não foi possível excluir o grupo.");
			setBusy(false);
		}
	}

	return (
		<div
			data-testid="community-danger-zone"
			className="mt-5 border border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20 rounded-lg p-3.5"
		>
			<h4 className="font-lora text-[15px] font-bold text-red-700 dark:text-red-300 mb-1">
				Zona de risco
			</h4>
			<p className="text-sm text-slate-700 dark:text-slate-200 mb-3">
				Excluir este grupo apaga a página, os pedidos de entrada e a lista de
				participantes. Os comentários continuam nos versículos.
			</p>
			<Button
				type="button"
				onClick={(press) => {
					keep(press);
					remove();
				}}
				disabled={busy}
				data-testid="community-delete"
				variant="danger-outline"
				size="md"
				className="border transition disabled:opacity-60"
			>
				Excluir grupo
			</Button>
		</div>
	);
}

/**
 * "Dados do grupo", for its creator and site moderators; deleting it is the
 * creator's alone.
 */
export function GroupDetails({
	community,
	draft,
	isCreator,
	onSaved,
	onDeleted,
}: {
	community: PublicCommunity;
	draft: ReturnType<typeof useDetailsDraft>;
	isCreator: boolean;
	onSaved: (saved: PublicCommunity) => void;
	onDeleted: () => void;
}) {
	return (
		<ManageCard
			section="dados"
			testId="community-manage-data"
			title="Dados do grupo"
		>
			<DetailsForm community={community} draft={draft} onSaved={onSaved} />
			{isCreator && (
				<DeleteGroup
					slug={community.slug}
					name={community.name}
					onDeleted={onDeleted}
				/>
			)}
		</ManageCard>
	);
}
