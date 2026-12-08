// The white sheet of the print page. Block layout and margins around the
// comments: a flex or grid box there stops the browser from splitting pages well.
// No dark-theme classes (the page forces the light theme, app/providers.tsx) and
// no filled areas: "background graphics" is off in the print window by default.
// Sizes are in pt and mm, so the screen shows what the paper gets.
import { Fragment, type CSSProperties } from "react";
import { CommentText } from "@/components/CommentText";
import { LogoQuotes } from "@/components/Logo";
import { TagIcon } from "@/components/TagIcon";
import type { Comment } from "@/domain/entities/Comment";
import { BRAND_NAME, BRAND_TAGLINE, LOGO_SRC, SITE_DOMAIN } from "@/lib/brand";
import {
	printDate,
	printPageCss,
	type PrintableChapter,
} from "@/lib/print-chapter";
import { getTagMetas, type TagMeta } from "@/lib/tag-meta";
import { PRINT_USE_RULE } from "@/lib/terms";

const KEEP_TOGETHER = "break-inside-avoid [page-break-inside:avoid]";

function Letterhead() {
	return (
		<header className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b-[1.5pt] border-logo-navy pb-[3mm] after:absolute after:-bottom-[1.2mm] after:left-0 after:w-[34mm] after:border-b-[1.2mm] after:border-logo-gold">
			{/* Wraps on the narrowest phones with large text, instead of spilling. */}
			<div className="flex flex-wrap items-center gap-[2.5mm]">
				{/* eslint-disable-next-line @next/next/no-img-element */}
				<img
					src={LOGO_SRC}
					alt=""
					width={68}
					height={48}
					className="h-[12mm] w-auto"
				/>
				<div>
					<p className="text-[14pt] font-bold leading-[1.15] text-logo-navy">
						{BRAND_NAME}
					</p>
					<p className="text-[8pt] font-light text-muted">{BRAND_TAGLINE}</p>
				</div>
			</div>
			<p className="text-[10pt] font-semibold text-accent">{SITE_DOMAIN}</p>
		</header>
	);
}

// The word is darkened as on the coloured pages of the reader; the drawing keeps
// the category's own colour.
function Category({ meta }: { meta: TagMeta }) {
	return (
		<span
			className="inline-block whitespace-nowrap font-semibold text-[color-mix(in_srgb,var(--category)_75%,#000)]"
			style={{ "--category": meta.color } as CSSProperties}
		>
			<TagIcon
				name={meta.icon}
				strokeWidth={2.2}
				aria-hidden="true"
				focusable="false"
				className="mr-[1mm] inline-block size-[3.2mm] align-[-0.55mm] text-(--category)"
			/>
			{meta.label}
		</span>
	);
}

/** Who wrote and what kind of comment; at the right, on what and when. */
function Byline({
	comment,
	reference,
}: {
	comment: Comment;
	reference: string;
}) {
	return (
		<p className="flex flex-wrap items-baseline gap-x-[3mm] break-after-avoid text-[8.5pt] leading-normal text-muted">
			<span className="min-w-0 text-[9.5pt] font-bold text-logo-navy wrap-anywhere">
				{comment.username}
			</span>{" "}
			<span className="inline-flex flex-wrap items-baseline gap-[2.5mm]">
				{getTagMetas(comment.tags ?? []).map((meta) => (
					<Fragment key={meta.label}>
						<Category meta={meta} />{" "}
					</Fragment>
				))}
			</span>
			<span className="ml-auto">
				{reference}
				{comment.createdAt && (
					<>
						{", "}
						<time dateTime={comment.createdAt.toISOString()}>
							{printDate(comment.createdAt)}
						</time>
					</>
				)}
			</span>
		</p>
	);
}

function Entry({
	comment,
	reference,
	className,
}: {
	comment: Comment;
	reference: string;
	className: string;
}) {
	return (
		<article
			aria-label={`Comentário de ${comment.username} em ${reference}`}
			className={className}
		>
			<Byline comment={comment} reference={reference} />
			<p className="mt-[1mm] text-[10.5pt] leading-[1.6] whitespace-pre-wrap break-words">
				<CommentText
					text={comment.text}
					bookReference={comment.bookReference}
				/>
			</p>
		</article>
	);
}

/** The verse itself, opened by the quotation marks of the logo. */
function VerseQuote({ text }: { text: string }) {
	return (
		<div className="relative mt-[3mm]">
			<LogoQuotes className="absolute left-0 top-[1.2mm] w-[6.5mm]" />
			<blockquote className="pl-[10mm] font-serif text-[11pt] leading-[1.75] text-logo-navy">
				{text}
			</blockquote>
		</div>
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
		<section className="mt-[8mm]">
			{/* Together, so a heading is never left at the foot of a page. The first
			    comment has no rule of its own: if it is longer than a page, one
			    would send it away and leave the heading alone. Under the title there
			    is no rule at all: that heading is already at the top, and a long
			    first comment would go to page 2, leaving the title alone. */}
			<div className={underTitle ? undefined : KEEP_TOGETHER}>
				<h2 className="break-after-avoid border-b-[0.6pt] border-slate-300 pb-[1mm] text-balance font-lora text-[14pt] font-bold text-logo-navy">
					{title}
				</h2>
				{quote && <VerseQuote text={quote} />}
				{entry(first, "mt-[4.5mm]")}
			</div>
			{rest.map((comment) => entry(comment, `mt-[4.5mm] ${KEEP_TOGETHER}`))}
		</section>
	);
}

/** The permission to print, where it came from and when. */
function Closing({
	address,
	generatedAt,
}: {
	address: string;
	generatedAt: Date;
}) {
	return (
		<footer
			className={`mt-[10mm] flow-root border-t-[1.5pt] border-logo-navy pt-[4mm] text-[8pt] leading-[1.55] text-muted break-before-avoid ${KEEP_TOGETHER}`}
		>
			{/* eslint-disable-next-line @next/next/no-img-element */}
			<img
				src={LOGO_SRC}
				alt=""
				width={51}
				height={36}
				className="float-left h-[9mm] w-auto"
			/>
			<div className="ml-[17mm]">
				<p className="text-[9pt] font-semibold text-logo-navy">
					{PRINT_USE_RULE}
				</p>
				<p className="mt-[1mm] break-all text-accent">{address}</p>
				<p className="mt-[0.5mm]">
					Gerado em {printDate(generatedAt)}. Os comentários são opiniões dos
					autores e não refletem posicionamento oficial dos mantenedores.
				</p>
			</div>
		</footer>
	);
}

interface PrintDocumentProps {
	bookName: string;
	chapter: number;
	data: PrintableChapter;
	/** Whose comments these are; null without a group. */
	subtitle: string | null;
	/** What a sheet with a group's comments only says about the group. */
	note?: string;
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
	note,
	emptyMessage,
	address,
	generatedAt,
}: PrintDocumentProps) {
	const chapterName = `${bookName} ${chapter}`;
	const hasOverview = data.overview.length > 0;

	return (
		// break-words: a username or group name may have nowhere to break.
		<main
			id="main-content"
			data-testid="print-document"
			className="bc-sheet max-w-[720px] mx-auto bg-white p-6 md:p-10 text-slate-900 break-words print:max-w-none print:p-0"
		>
			<style
				// skipcq: JS-0440 - our own CSS; printPageCss escapes the book's name
				dangerouslySetInnerHTML={{ __html: printPageCss(chapterName) }}
			/>
			<Letterhead />
			{/* Balanced, so a long book name never leaves the number alone. Smaller
			    on the narrowest phones, where large text would cut "Comentários". */}
			<h1 className="mt-[8mm] break-after-avoid text-balance font-lora text-[24pt] max-[360px]:text-[18pt] font-bold leading-[1.2] text-logo-navy">
				Comentários de {chapterName}
			</h1>
			{subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
			{note && <p className="mt-0.5 text-xs text-slate-500">{note}</p>}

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

			<Closing address={address} generatedAt={generatedAt} />
		</main>
	);
}
