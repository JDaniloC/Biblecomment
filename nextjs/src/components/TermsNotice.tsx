"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/Button";
import {
	TERMS_EFFECTIVE_DATE,
	TERMS_NOTICE_KEY,
	isTermsNoticeOver,
} from "@/lib/terms";

/**
 * Announces a change to the terms of use on the home pages. It is in the
 * server's HTML, so it does not push the page down after loading; whoever
 * closed it has it hidden before the first paint (see lib/terms).
 */
export function TermsNotice() {
	const [over, setOver] = useState(false);

	useEffect(() => {
		let dismissed: string | null = null;
		try {
			dismissed = localStorage.getItem(TERMS_NOTICE_KEY);
		} catch {
			// Blocked storage: only the 30 days apply.
		}
		setOver(isTermsNoticeOver(Date.now(), dismissed));
	}, []);

	if (over) return null;

	const close = () => {
		// Also hides the copy the other page mounts, before its effect runs.
		document.documentElement.setAttribute("data-terms-notice", "closed");
		try {
			localStorage.setItem(TERMS_NOTICE_KEY, TERMS_EFFECTIVE_DATE);
		} catch {
			// It stays closed for this visit anyway.
		}
		setOver(true);
	};

	return (
		<aside
			aria-label="Mudança nos Termos de Uso"
			data-testid="terms-notice"
			className="bc-terms-notice border-b border-stone-200 dark:border-slate-700 bg-stone-100 dark:bg-slate-800"
		>
			{/* Keeps search engines from showing this as the page's description.
			    Google reads it on div, span and section only, not on <aside>. */}
			<div
				data-nosnippet
				className="mx-auto flex max-w-6xl items-start gap-2 px-4 py-1.5 max-[359px]:gap-1 max-[359px]:px-3"
			>
				<p className="m-0 min-w-0 flex-1 py-2 text-sm text-stone-700 dark:text-slate-200 sm:text-center max-[359px]:text-[13px]">
					Os Termos de Uso mudaram: os comentários publicados podem ser
					impressos ou salvos em PDF para estudo pessoal e uso na igreja,
					citando o autor e sem fim comercial.{" "}
					<Link
						href="/terms"
						className="whitespace-nowrap font-semibold text-accent underline"
					>
						Ver os Termos
					</Link>
				</p>
				<Button
					type="button"
					variant="muted"
					size="icon"
					className="shrink-0"
					aria-label="Fechar aviso sobre os Termos de Uso"
					onClick={close}
				>
					<span aria-hidden="true">✕</span>
				</Button>
			</div>
		</aside>
	);
}
