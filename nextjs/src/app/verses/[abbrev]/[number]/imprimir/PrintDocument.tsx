// The white sheet of the print page. Block layout and margins only: a flex or
// grid box around the comments stops the browser from splitting pages well.
// No dark-theme classes: the page forces the light theme (app/providers.tsx).
import { CommentText } from "@/components/CommentText";
import type { Comment } from "@/domain/entities/Comment";
import { printDate, type PrintableChapter } from "@/lib/print-chapter";
import { getTagMetas } from "@/lib/tag-meta";

const KEEP_TOGETHER = "break-inside-avoid [page-break-inside:avoid]";

function Entry({
	comment,
	reference,
	className,
}: {
	comment: Comment;
	reference: string;
	className: string;
}) {
	const categories = getTagMetas(comment.tags ?? [])
		.map((meta) => meta.label)
		.join(", ");

	return (
		<article
			aria-label={`Comentário de ${comment.username} em ${reference}`}
			className={className}
		>
			<p className="text-xs font-semibold text-slate-600">
				{reference} · {comment.username}
				{comment.createdAt && (
					<>
						{" · "}
						<time dateTime={comment.createdAt.toISOString()}>
							{printDate(comment.createdAt)}
						</time>
					</>
				)}
				{" · "}
				{categories}
			</p>
			<p className="mt-1 text-sm leading-6 whitespace-pre-wrap break-words">
				<CommentText
					text={comment.text}
					bookReference={comment.bookReference}
				/>
			</p>
		</article>
	);
}

function Section({
	title,
	reference,
	quote,
	comments,
	underTitle,
}: {
	title: string;
	reference: string;
	quote?: string;
	comments: Comment[];
	/** The first section of the document. */
	underTitle: boolean;
}) {
	const [first, ...rest] = comments;
	const entry = (comment: Comment, className: string) => (
		<Entry
			key={comment._id}
			comment={comment}
			reference={reference}
			className={className}
		/>
	);

	return (
		<section className="mt-8">
			{/* Together, so a heading is never left at the foot of a page. The first
			    comment has no rule of its own: if it is longer than a page, one
			    would send it away and leave the heading alone. Under the title there
			    is no rule at all: that heading is already at the top, and a long
			    first comment would go to page 2, leaving the title alone. */}
			<div className={underTitle ? undefined : KEEP_TOGETHER}>
				<h2 className="font-lora text-lg font-bold">{title}</h2>
				{quote && (
					<blockquote className="mt-2 border-l-2 border-slate-300 pl-3 font-serif text-[13px] leading-6 text-slate-700">
						{quote}
					</blockquote>
				)}
				{entry(first, "mt-4")}
			</div>
			{rest.map((comment) => entry(comment, `mt-4 ${KEEP_TOGETHER}`))}
		</section>
	);
}

interface PrintDocumentProps {
	bookName: string;
	chapter: number;
	data: PrintableChapter;
	/** Whose comments these are; null without a community. */
	subtitle: string | null;
	/** Shown instead of the sections when there is nothing to print. */
	emptyMessage: string;
	/** Public address of the chapter. */
	address: string;
	generatedAt: Date;
}

export function PrintDocument({
	bookName,
	chapter,
	data,
	subtitle,
	emptyMessage,
	address,
	generatedAt,
}: PrintDocumentProps) {
	const chapterName = `${bookName} ${chapter}`;
	const hasOverview = data.overview.length > 0;

	return (
		// break-words: a username or community name may have nowhere to break.
		<main
			id="main-content"
			data-testid="print-document"
			className="max-w-[720px] mx-auto bg-white p-6 md:p-10 text-slate-900 break-words print:max-w-none print:p-0"
		>
			<h1 className="font-lora text-2xl font-bold">
				Comentários de {chapterName}
			</h1>
			{subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}

			{data.total === 0 && (
				<p className="mt-6 text-slate-600">{emptyMessage}</p>
			)}

			{hasOverview && (
				<Section
					title="Visão geral do capítulo"
					reference={chapterName}
					comments={data.overview}
					underTitle
				/>
			)}
			{data.verses.map(({ verse, comments }, index) => {
				const reference = `${chapterName}:${verse.verseNumber}`;
				return (
					<Section
						key={verse.verseNumber}
						title={reference}
						reference={reference}
						quote={verse.text}
						comments={comments}
						underTitle={!hasOverview && index === 0}
					/>
				);
			})}

			<footer
				className={`mt-10 border-t border-slate-300 pt-3 text-xs text-slate-600 break-before-avoid ${KEEP_TOGETHER}`}
			>
				<p className="break-all">{address}</p>
				<p className="mt-1">
					Gerado em {printDate(generatedAt)}. Os comentários são opiniões dos
					autores e não refletem posicionamento oficial dos mantenedores.
				</p>
			</footer>
		</main>
	);
}
