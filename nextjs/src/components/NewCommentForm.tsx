"use client";

import { useState, useCallback, useRef, type CSSProperties } from "react";
import { useNotification } from "@/contexts/NotificationContext";
import { commentsService } from "@/services/comments";
import { TagIcon } from "@/components/TagIcon";
import { CloseIcon } from "@/components/CloseIcon";
import { TAG_META, TAG_ORDER, normalizeTags } from "@/lib/tag-meta";
import type { CommentData } from "@/lib/comment-data";
import { Button } from "@/components/Button";
import { InsertSourceButton } from "@/components/InsertSourceButton";
import {
	COMMENT_MAX_LENGTH,
	COMMENT_MIN_LENGTH,
	commentLength,
} from "@/lib/comment-sources";

const TAGS = TAG_ORDER.map((key) => ({ key, meta: TAG_META[key] }));

interface NewCommentFormProps {
	title: string;
	onClose: () => void;
	onSaved: (comment: CommentData) => void;
	post: true;
	verseId: string;
	onTitle?: boolean;
	initialText?: string;
}

interface EditCommentFormProps {
	title: string;
	onClose: () => void;
	onSaved: (comment: CommentData) => void;
	post: false;
	commentId: string;
	initialText?: string;
	initialTags: string[];
}

type Props = NewCommentFormProps | EditCommentFormProps;

export default function NewCommentForm(props: Props) {
	const { handleNotification } = useNotification();
	const [text, setText] = useState(props.initialText ?? "");
	// An edit opens with the comment's categories selected: saving sends the
	// whole list, so a category left off here is removed from the comment.
	const [tags, setTags] = useState<Record<string, boolean>>(() => {
		const selected = props.post ? [] : normalizeTags(props.initialTags);
		return Object.fromEntries(
			TAG_ORDER.map((key) => [key, selected.includes(key)]),
		);
	});
	const [submitting, setSubmitting] = useState(false);

	const textareaRef = useRef<HTMLTextAreaElement>(null);

	const length = commentLength(text);
	const charValid = !length.tooShort && !length.tooLong;

	const handleTagToggle = useCallback((key: string) => {
		setTags((prev) => ({ ...prev, [key]: !prev[key] }));
	}, []);

	const handleTextChange = useCallback(
		(e: React.ChangeEvent<HTMLTextAreaElement>) => {
			let val = e.target.value;
			if (val.slice(-2) === "  ") val = val.slice(0, -1);
			setText(val);
		},
		[],
	);

	const handleSubmit = useCallback(
		async (e: React.FormEvent) => {
			e.preventDefault();
			if (!charValid) {
				handleNotification(
					"info",
					`Reescreva o comentário entre ${COMMENT_MIN_LENGTH}-${COMMENT_MAX_LENGTH} caracteres!`,
				);
				return;
			}
			const tagList = Object.entries(tags)
				.filter(([, v]) => v)
				.map(([k]) => k);
			setSubmitting(true);
			try {
				const saved = props.post
					? await commentsService.createForVerse(props.verseId, {
							text,
							tags: tagList,
							onTitle: props.onTitle ?? false,
						})
					: await commentsService.update(props.commentId, {
							text,
							tags: tagList,
						});
				handleNotification(
					"success",
					props.post ? "Comentário enviado!" : "Comentário editado!",
				);
				props.onSaved(saved as unknown as CommentData);
				props.onClose();
			} catch (err: unknown) {
				const msg = (err as Error)?.message ?? "Erro ao salvar.";
				handleNotification("error", msg);
			} finally {
				setSubmitting(false);
			}
		},
		[charValid, tags, text, props, handleNotification],
	);

	return (
		<div className="p-5">
			<div className="flex items-center justify-between mb-4">
				<h2 className="text-lg font-semibold text-gray-800 dark:text-slate-100">
					{props.title}
				</h2>
				<Button
					type="button"
					onClick={props.onClose}
					variant="muted"
					aria-label="Fechar"
				>
					<CloseIcon />
				</Button>
			</div>

			<form onSubmit={handleSubmit} className="space-y-4">
				<div className="flex items-center gap-3">
					{TAGS.map(({ key, meta }) => {
						const active = tags[key];
						return (
							<label
								key={key}
								title={meta.label}
								aria-label={meta.label}
								// `bc-category`: how the dark theme draws it (globals.css).
								className={`bc-category cursor-pointer inline-flex items-center justify-center w-8 h-8 rounded-md transition ${active ? "scale-110" : "opacity-40"}`}
								data-selected={active || undefined}
								style={
									{
										color: meta.color,
										background: active ? meta.bg : "transparent",
										"--bc-category": meta.color,
									} as CSSProperties
								}
							>
								<input
									type="checkbox"
									className="sr-only"
									checked={active}
									onChange={() => handleTagToggle(key)}
								/>
								<TagIcon
									name={meta.icon}
									width={20}
									height={20}
									className="bc-category-icon"
								/>
							</label>
						);
					})}
					<span className="ml-auto text-xs text-gray-400">
						{length.shown}/{length.target}
					</span>
				</div>

				<label htmlFor="new-comment-text" className="sr-only">
					Texto do comentário
				</label>
				<div>
					<textarea
						ref={textareaRef}
						id="new-comment-text"
						value={text}
						onChange={handleTextChange}
						placeholder="Descreva seu comentário"
						rows={7}
						className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm resize-y min-h-[150px] max-h-[60vh] focus:outline-none focus:ring-2 focus:ring-blue-400"
					/>
					<InsertSourceButton textareaRef={textareaRef} onInsert={setText} />
				</div>

				<Button
					type="submit"
					disabled={!charValid || submitting}
					variant="success"
					className="w-full py-2 rounded-lg font-medium disabled:opacity-50 transition"
				>
					{submitting ? "Enviando..." : "Enviar"}
				</Button>
			</form>
		</div>
	);
}
