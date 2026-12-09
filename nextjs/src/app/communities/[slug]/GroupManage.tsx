"use client";

import { Button } from "@/components/Button";
import { firstPressOnly } from "@/lib/first-press";
import type { canRemove, ManageSection } from "@/lib/group-manage";
import type { PublicCommunity } from "@/lib/public-community";
import { GroupDetails, type useDetailsDraft } from "./GroupDetails";
import { GroupManagePeople } from "./GroupManagePeople";
import {
	FilteredList,
	ManageCard,
	ROW,
	SMALL,
	useKeyboardReturn,
} from "./manage-parts";
import { PersonName } from "./PersonName";
import type { usePeople } from "./usePeople";
import type { useRequests } from "./useRequests";

function noRequests({ loading, failed }: ReturnType<typeof useRequests>) {
	if (loading) return "Carregando…";
	return failed
		? "Não foi possível carregar os pedidos."
		: "Nenhum pedido no momento.";
}

function Requests({ requests }: { requests: ReturnType<typeof useRequests> }) {
	const keep = useKeyboardReturn(requests.saving, "pedidos");
	return (
		<ManageCard section="pedidos" testId="community-moderation" title="Pedidos">
			<FilteredList
				rows={requests.pending}
				label="Filtrar pedidos"
				testId="community-pending-filter"
				empty={noRequests(requests)}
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
								onClick={firstPressOnly((press) => {
									keep(press);
									requests.approve(request.userId);
								})}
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
								onClick={firstPressOnly((press) => {
									keep(press);
									requests.reject(request.userId);
								})}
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
		</ManageCard>
	);
}

/** The tools of who leads a group, in the place of its notes and people. */
export function GroupManage({
	community,
	sections,
	viewer,
	requests,
	members,
	draft,
	onSaved,
	onDeleted,
	onClose,
}: {
	community: PublicCommunity;
	sections: ManageSection[];
	viewer: Parameters<typeof canRemove>[0];
	requests: ReturnType<typeof useRequests>;
	members: ReturnType<typeof usePeople>;
	draft: ReturnType<typeof useDetailsDraft>;
	onSaved: (saved: PublicCommunity) => void;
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
			{sections.includes("pedidos") && <Requests requests={requests} />}
			{sections.includes("pessoas") && (
				<GroupManagePeople members={members} viewer={viewer} />
			)}
			{sections.includes("dados") && (
				<GroupDetails
					community={community}
					draft={draft}
					isCreator={viewer.isCreator}
					onSaved={onSaved}
					onDeleted={onDeleted}
				/>
			)}
		</section>
	);
}
