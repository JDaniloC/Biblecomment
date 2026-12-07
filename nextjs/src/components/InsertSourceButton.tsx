"use client";

import { useEffect, useId, useRef, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/Button";
import { COMMENT_MAX_LENGTH, insertSource } from "@/lib/comment-sources";

interface InsertSourceButtonProps {
	textareaRef: RefObject<HTMLTextAreaElement | null>;
	onInsert: (text: string) => void;
}

/** Writes an empty "[Fonte: ]" at the caret of a comment editor. */
export function InsertSourceButton({
	textareaRef,
	onInsert,
}: InsertSourceButtonProps) {
	const hintId = useId();
	// A textarea nobody has focused reports a caret that means nothing.
	const focused = useRef(false);

	useEffect(() => {
		const textarea = textareaRef.current;
		if (!textarea) return undefined;
		const remember = () => {
			focused.current = true;
		};
		textarea.addEventListener("focus", remember);
		return () => textarea.removeEventListener("focus", remember);
	}, [textareaRef]);

	const insert = () => {
		const textarea = textareaRef.current;
		if (!textarea) return;
		const at = focused.current ? textarea.selectionEnd : textarea.value.length;
		const next = insertSource(textarea.value, at);
		flushSync(() => onInsert(next.text));
		// Without the blur, Chrome and WebKit can leave the caret off screen.
		textarea.blur();
		textarea.setSelectionRange(next.caret, next.caret);
		textarea.focus();
	};

	return (
		<div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5">
			<Button
				type="button"
				data-testid="insert-source"
				aria-describedby={hintId}
				// Keeps the focus, and the selection, in the textarea.
				onMouseDown={(event) => event.preventDefault()}
				onClick={insert}
				variant="outline-faint"
				className="border rounded-md px-2.5 py-1 text-xs font-medium"
			>
				Inserir fonte
			</Button>
			<span id={hintId} className="text-[11px] text-muted">
				Entre aspas logo antes da fonte, a citação ganha destaque. Fontes não
				contam no limite de {COMMENT_MAX_LENGTH}.
			</span>
		</div>
	);
}
