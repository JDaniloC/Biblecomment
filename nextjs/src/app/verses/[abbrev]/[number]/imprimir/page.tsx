/**
 * The comments of a chapter, laid out for the browser's own print window
 * ("Salvar como PDF" included). Public, like reading the chapter.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { buttonClass } from "@/components/Button";
import { MongoBookRepository } from "@/infrastructure/repositories/MongoBookRepository";
import { MongoCommentRepository } from "@/infrastructure/repositories/MongoCommentRepository";
import { MongoCommunityMembershipRepository } from "@/infrastructure/repositories/MongoCommunityMembershipRepository";
import { MongoCommunityRepository } from "@/infrastructure/repositories/MongoCommunityRepository";
import { MongoUserRepository } from "@/infrastructure/repositories/MongoUserRepository";
import { MongoVerseRepository } from "@/infrastructure/repositories/MongoVerseRepository";
import { BRAND_NAME } from "@/lib/brand";
import { GROUP_NOT_OFFICIAL } from "@/lib/group-copy";
import { buildPrintableChapter, printHref } from "@/lib/print-chapter";
import { PrintActions } from "./PrintActions";
import { PrintDocument } from "./PrintDocument";

// A cached copy could keep showing a comment that was hidden afterwards.
export const dynamic = "force-dynamic";

type Params = { abbrev: string; number: string };
type SearchParams = {
	comunidade?: string | string[];
	todos?: string | string[];
};

export async function generateMetadata({
	params,
}: {
	params: Promise<Params>;
}): Promise<Metadata> {
	const { abbrev, number } = await params;
	const book = await new MongoBookRepository().findByAbbrev(abbrev);
	return {
		// The browser suggests this as the name of the PDF file and may print it
		// above the sheet, so the name is written as on the sheet.
		title: book
			? { absolute: `Comentários de ${book.name} ${number} - ${BRAND_NAME}` }
			: undefined,
		robots: { index: false, follow: true },
	};
}

/**
 * The community named in the address with its approved members, or null. As in
 * the comment panel, a community's comments are those of its approved members.
 */
async function findCommunity(value: string | string[] | undefined) {
	const slug = typeof value === "string" ? value.trim().toLowerCase() : "";
	if (!slug) return null;
	const community = await new MongoCommunityRepository().findBySlug(slug);
	if (!community?._id) return null;
	const ids = await new MongoCommunityMembershipRepository().approvedUserIds(
		community._id,
	);
	const users = ids.length
		? await new MongoUserRepository().findManyByIds(ids)
		: [];
	return {
		slug: community.slug,
		name: community.name,
		members: new Set(users.map((u) => u.username)),
	};
}

export default async function PrintChapterPage({
	params,
	searchParams,
}: {
	params: Promise<Params>;
	searchParams: Promise<SearchParams>;
}) {
	const { abbrev, number } = await params;
	const book = await new MongoBookRepository().findByAbbrev(abbrev);
	if (!book) redirect("/");

	if (!/^\d+$/.test(number)) notFound();
	const chapter = Number(number);
	const verses = await new MongoVerseRepository().findByAbbrevAndChapter(
		abbrev,
		chapter,
	);
	if (verses.length === 0) notFound();

	const { comunidade, todos } = await searchParams;
	const [comments, community] = await Promise.all([
		new MongoCommentRepository().findPrintableByVerseIds(
			verses.map((v) => v._id).filter((id): id is string => Boolean(id)),
		),
		findCommunity(comunidade),
	]);

	const showAll = todos === "1";
	const select = (onlyMembers: boolean) =>
		buildPrintableChapter(
			verses,
			comments,
			community && { members: community.members, onlyMembers },
		);
	const data = select(!showAll);

	const chapterName = `${book.name} ${chapter}`;
	const chapterPath = `/verses/${abbrev}/${chapter}`;
	const base = (process.env.NEXTAUTH_URL ?? "http://localhost:3000").replace(
		/\/+$/,
		"",
	);

	let subtitle: string | null = null;
	let emptyMessage = "Este capítulo ainda não tem comentários.";
	if (community && showAll) {
		subtitle = "Todos os comentários";
	} else if (community) {
		subtitle = `Somente membros do grupo ${community.name}`;
		emptyMessage = `Nenhum comentário de membros de ${community.name} neste capítulo.`;
	}

	return (
		// Directly under <body>: on paper, globals.css hides everything else.
		<div
			data-print-page
			className="min-h-screen bg-stone-100 py-6 print:min-h-0 print:bg-white print:py-0"
		>
			<div
				data-testid="print-toolbar"
				className="max-w-[720px] mx-auto px-6 md:px-10 mb-4 print:hidden"
			>
				<Link
					href={chapterPath}
					className={buttonClass({ variant: "link", className: "text-sm" })}
				>
					← Voltar a {chapterName}
				</Link>

				{community && (
					<nav
						aria-label="Quais comentários imprimir"
						className="mt-4 flex flex-wrap gap-2"
					>
						{[
							{
								all: false,
								label: "Só do grupo",
								count: select(true).total,
							},
							{ all: true, label: "Todos", count: select(false).total },
						].map(({ all, label, count }) => (
							<Link
								key={label}
								href={printHref(abbrev, chapter, community.slug, all)}
								aria-current={all === showAll ? "page" : undefined}
								className={buttonClass({
									variant: all === showAll ? "primary" : "toggle",
									className: `px-3 py-1.5 rounded-md text-xs border ${all === showAll ? "font-bold" : "font-medium"}`,
								})}
							>
								{label} ({count})
							</Link>
						))}
					</nav>
				)}

				{data.total > 0 && (
					// The key renews the address it may be showing after a switch.
					<PrintActions key={showAll ? "all" : "community"} />
				)}
			</div>

			<PrintDocument
				bookName={book.name}
				chapter={chapter}
				data={data}
				subtitle={subtitle}
				note={community && !showAll ? GROUP_NOT_OFFICIAL : undefined}
				emptyMessage={emptyMessage}
				address={`${base}${chapterPath}`}
				generatedAt={new Date()}
			/>
		</div>
	);
}
