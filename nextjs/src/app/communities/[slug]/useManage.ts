"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { sectionAsked, type ManageSection } from "@/lib/group-manage";

/** The id of a section of "Gerenciar" on the page. */
export const sectionId = (section: ManageSection) => `gerenciar-${section}`;

/**
 * "Gerenciar" as the address says it, in `?gerenciar=`: open or closed, and on
 * which section. A link to a section, such as a join notice, takes the screen
 * and the keyboard there once its lists are in (`ready`), unless something is
 * being typed by then.
 */
export function useManage(sections: ManageSection[], ready: boolean) {
	const params = useSearchParams();
	const section = sectionAsked(params.get("gerenciar"), sections);
	// The address the screen has already gone to.
	const reachedRef = useRef<typeof params | null>(null);
	// Opened with the button, which the screen and the keyboard stay by.
	const pressedRef = useRef(false);

	useEffect(() => {
		if (!section || !ready || reachedRef.current === params) return undefined;
		if (pressedRef.current) {
			pressedRef.current = false;
			reachedRef.current = params;
			return undefined;
		}
		const frame = window.requestAnimationFrame(() => {
			reachedRef.current = params;
			if (document.activeElement?.matches("input, textarea")) return;
			const target = document.getElementById(sectionId(section));
			target?.scrollIntoView({ block: "start" });
			target?.focus({ preventScroll: true });
		});
		return () => {
			window.cancelAnimationFrame(frame);
		};
	}, [params, section, ready]);

	/** The same history entry, so that Back still leaves the page. */
	function write(next: ManageSection | null) {
		const url = new URL(window.location.href);
		if (next) url.searchParams.set("gerenciar", next);
		else url.searchParams.delete("gerenciar");
		window.history.replaceState(null, "", url);
	}

	return {
		section,
		open() {
			pressedRef.current = true;
			write(sections[0] ?? null);
		},
		close() {
			write(null);
		},
	};
}
