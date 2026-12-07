"use client";

import { Fragment, useMemo } from "react";
import Link from "next/link";
import { Button } from "@/components/Button";
import { diffWords, type DiffPart } from "@/lib/text-diff";
import type { ReviewItem, ReviewQueuePage } from "@/services/moderation";

const TEXT_CLASS =
	"text-[13px] text-gray-700 dark:text-slate-200 leading-[22.75px] m-0 whitespace-pre-wrap break-words";
const LABEL_CLASS =
	"text-[11px] font-semibold text-slate-500 dark:text-slate-400 m-0 mb-1";
// Underlined and struck through, so the difference does not rest on colour.
const ADDED_CLASS =
	"bg-emerald-100 dark:bg-emerald-800 text-emerald-900 dark:text-emerald-50 underline underline-offset-2 rounded-sm";
const REMOVED_CLASS =
	"bg-red-100 dark:bg-red-800 text-red-900 dark:text-red-50 line-through rounded-sm";

function Parts({ parts, as: Mark }: { parts: DiffPart[]; as: "ins" | "del" }) {
	return parts.map((part, i) =>
		part.changed ? (
			// skipcq: JS-0437 - a diff's parts have no id and are never reordered
			<Mark key={i} className={Mark === "ins" ? ADDED_CLASS : REMOVED_CLASS}>
				{part.text}
			</Mark>
		) : (
			// skipcq: JS-0437 - a diff's parts have no id and are never reordered
			<Fragment key={i}>{part.text}</Fragment>
		),
	);
}

/** What the marks alone would not show. */
function unseenChange(parts: DiffPart[]): string | null {
	const changed = parts.filter((part) => part.changed);
	if (changed.length === 0) return "O texto voltou a ser igual ao verificado.";
	if (changed.every((part) => !part.text.trim())) {
		return "Só mudaram espaços ou quebras de linha.";
	}
	return null;
}

/** The new text, then the verified one, each with what the other lacks marked. */
function Comparison({ before, after }: { before: string; after: string }) {
	const diff = useMemo(() => diffWords(before, after), [before, after]);
	const note = unseenChange([...diff.before, ...diff.after]);
	return (
		<div className="flex flex-col gap-3 mb-3">
			<div>
				<p className={LABEL_CLASS}>Como está agora</p>
				<p data-testid="review-now" className={TEXT_CLASS}>
					<Parts parts={diff.after} as="ins" />
				</p>
			</div>
			<div className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-3 py-2">
				<p className={LABEL_CLASS}>Como estava quando foi verificado</p>
				<p data-testid="review-before" className={TEXT_CLASS}>
					<Parts parts={diff.before} as="del" />
				</p>
			</div>
			{note && (
				<p className="text-[11px] text-slate-500 dark:text-slate-400 m-0">
					{note}
				</p>
			)}
		</div>
	);
}

function summary({ total, editedTotal }: ReviewQueuePage): string {
	const others = total - editedTotal;
	if (editedTotal === 0) return `${others} sem selo`;
	const edited =
		editedTotal === 1
			? "1 editado depois de verificado"
			: `${editedTotal} editados depois de verificados`;
	if (others === 0) return edited;
	const rest = others === 1 ? "1 outro sem selo" : `${others} outros sem selo`;
	return `${edited} · ${rest}`;
}

interface Props {
	queue: ReviewQueuePage | null;
	loading: boolean;
	busyId: string | null;
	onReload: () => void;
	onLoadMore: () => void;
	onVerify: (item: ReviewItem) => void;
	dateFormat: (d?: Date | string) => string;
}

export function ReviewTab({
	queue,
	loading,
	busyId,
	onReload,
	onLoadMore,
	onVerify,
	dateFormat,
}: Props) {
	return (
		<section role="tabpanel">
			<div className="flex items-baseline justify-between mb-4 gap-3 flex-wrap">
				<h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
					Para revisar
				</h2>
				<Button
					type="button"
					onClick={onReload}
					variant="link"
					className="text-xs disabled:opacity-50"
					disabled={loading}
				>
					{loading ? "Atualizando…" : "Atualizar"}
				</Button>
			</div>

			{!queue ? (
				<div className="text-center text-slate-400 py-10">
					{loading ? "Carregando…" : "Não foi possível carregar a lista."}
				</div>
			) : queue.total === 0 ? (
				<div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
					Nenhum comentário esperando revisão.
				</div>
			) : (
				<div className="flex flex-col gap-3">
					<p
						data-testid="review-summary"
						className="text-xs text-slate-500 dark:text-slate-400 m-0"
					>
						{summary(queue)}
					</p>
					{queue.items.map((item) => {
						const { comment: c, textWhenVerified, editedAt } = item;
						const edited = textWhenVerified !== undefined;
						return (
							<div
								key={c._id}
								data-testid={`review-item-${c._id}`}
								className={
									edited
										? "bg-white dark:bg-slate-900 border-l-4 border-y border-r border-slate-200 dark:border-slate-700 border-l-amber-400 dark:border-l-amber-400 rounded-r-[10px] py-3.5 px-[18px]"
										: "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg py-3.5 px-[18px]"
								}
							>
								{/* Unlike the other tabs' rows, these wrap instead of spilling. */}
								<div className="flex items-center gap-2 mb-2 flex-wrap">
									<Link
										href={`/u/${c.username}`}
										className="min-w-0 [overflow-wrap:anywhere] font-semibold text-[13px] text-slate-800 dark:text-slate-100 hover:underline"
									>
										@{c.username}
									</Link>
									{c.bookReference && (
										<span className="inline-flex items-center bg-brand-tint rounded px-[7px] min-h-5">
											<span className="font-bold text-xs text-brand leading-[18px]">
												{c.bookReference}
											</span>
										</span>
									)}
									{edited && (
										<span
											className="inline-flex items-center bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 rounded-full px-2.5 py-0.5 min-h-5 text-[11px] leading-4 font-semibold"
											title={
												editedAt
													? `Editado em ${dateFormat(editedAt)}`
													: undefined
											}
										>
											Editado depois de verificado
										</span>
									)}
									<span className="ml-auto text-[11px] text-slate-400 dark:text-slate-500">
										{dateFormat(c.createdAt)}
									</span>
								</div>
								{edited ? (
									<Comparison before={textWhenVerified} after={c.text} />
								) : (
									<p className={`${TEXT_CLASS} mb-3`}>{c.text}</p>
								)}
								<div className="flex justify-end">
									<Button
										type="button"
										onClick={() => onVerify(item)}
										disabled={busyId === c._id}
										variant="success"
										size="compact"
										className="transition disabled:opacity-50"
									>
										Verificar
									</Button>
								</div>
							</div>
						);
					})}

					{queue.nextCursor && (
						<div className="flex items-center justify-center mt-2">
							<Button
								type="button"
								onClick={onLoadMore}
								disabled={loading}
								variant="secondary"
								size="md"
								className="border transition disabled:opacity-50"
							>
								{loading ? "Carregando…" : "Carregar mais"}
							</Button>
						</div>
					)}
				</div>
			)}
		</section>
	);
}
