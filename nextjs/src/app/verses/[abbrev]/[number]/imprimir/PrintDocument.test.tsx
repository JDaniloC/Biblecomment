import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CommentText } from "@/components/CommentText";
import type { Comment } from "@/domain/entities/Comment";
import type { Verse } from "@/domain/entities/Verse";
import { buildPrintableChapter } from "@/lib/print-chapter";
import { PrintDocument } from "./PrintDocument";

// Invented data: nothing here comes from a real comment.
const VERSES: Verse[] = [1, 2].map((verseNumber) => ({
	_id: `v${verseNumber}`,
	abbrev: "gn",
	chapter: 1,
	verseNumber,
	text: `Versículo de teste ${verseNumber}.`,
}));

const comment = (overrides: Partial<Comment>): Comment => ({
	verseId: "v1",
	username: "alice",
	onTitle: false,
	bookReference: "gn 1:1",
	text: "Nota de teste.",
	tags: [],
	createdAt: new Date("2026-03-05T15:00:00Z"),
	...overrides,
});

const COMMENTS = [
	comment({
		_id: "on-verse",
		username: "bob",
		text: "Compare com o v. 2 deste capítulo.",
		tags: ["exegese", "pessoal"],
	}),
	comment({ _id: "no-tag", text: "Uma nota sem categoria." }),
	comment({
		_id: "overview",
		onTitle: true,
		text: "Panorama do capítulo.",
		tags: ["devocional"],
		createdAt: new Date("2026-03-01T02:00:00Z"),
	}),
];

const render = (overrides: Partial<Parameters<typeof PrintDocument>[0]> = {}) =>
	renderToStaticMarkup(
		<PrintDocument
			bookName="Gênesis"
			chapter={1}
			data={buildPrintableChapter(VERSES, COMMENTS, null)}
			subtitle={null}
			emptyMessage="Este capítulo ainda não tem comentários."
			address="https://exemplo.test/verses/gn/1"
			generatedAt={new Date("2026-12-07T12:00:00Z")}
			{...overrides}
		/>,
	);

const textOf = (html: string) => html.replace(/<[^>]*>/g, "");

const articles = (html: string) =>
	html.match(/<article[\s\S]*?<\/article>/g) ?? [];

describe("PrintDocument", () => {
	it("gives every comment its reference, author, date and category", () => {
		expect(articles(render()).map(textOf)).toEqual([
			"Gênesis 1 · alice · 28/02/2026 · DevocionalPanorama do capítulo.",
			"Gênesis 1:1 · bob · 05/03/2026 · Pessoal, ExegeseCompare com o v. 2 deste capítulo.",
			"Gênesis 1:1 · alice · 05/03/2026 · ComentárioUma nota sem categoria.",
		]);
	});

	it("names each comment and dates it for machines too", () => {
		const [overview, onVerse] = articles(render());

		expect(overview).toContain('aria-label="Comentário de alice em Gênesis 1"');
		expect(onVerse).toContain('aria-label="Comentário de bob em Gênesis 1:1"');
		expect(onVerse).toContain('dateTime="2026-03-05T15:00:00.000Z"');
	});

	it("puts the overview first, then each commented verse with its text", () => {
		const html = render();
		const headings = (html.match(/<h2[\s\S]*?<\/h2>/g) ?? []).map(textOf);

		expect(html.match(/<h1/g)).toHaveLength(1);
		expect(headings).toEqual(["Visão geral do capítulo", "Gênesis 1:1"]);
		expect(html).toMatch(
			/<blockquote[^>]*>Versículo de teste 1\.<\/blockquote>/,
		);
		expect(html).not.toContain("Versículo de teste 2.");
	});

	// Forbidding both to split strands the heading on a page of its own when that
	// first comment is longer than a page: the browser moves the comment away.
	it("lets the box with the heading be what holds a section's first comment", () => {
		const [overview, first, second] = articles(render());

		expect(overview).not.toContain("break-inside");
		expect(first).not.toContain("break-inside");
		expect(second).toContain("break-inside-avoid");
		expect(render()).toMatch(
			/<div class="break-inside-avoid [^"]*"><h2[^>]*>Gênesis 1:1<\/h2>/,
		);
	});

	// The section under the title cannot strand its heading, and holding it whole
	// sent a long first comment to page 2, leaving the title alone on page 1.
	it("lets the section under the title split, with or without an overview", () => {
		const section = (html: string) =>
			html.match(/<section[\s\S]*?<\/section>/)?.[0] ?? "";

		expect(section(render())).toContain("Visão geral do capítulo");
		expect(section(render())).not.toContain("break-inside");

		const noOverview = render({
			data: buildPrintableChapter(
				VERSES,
				COMMENTS.filter((c) => !c.onTitle),
				null,
			),
		});
		const [first, second] = articles(noOverview);
		expect(noOverview).not.toMatch(/<div class="break-inside-avoid[^"]*"><h2/);
		expect(first).not.toContain("break-inside");
		expect(second).toContain("break-inside-avoid");
	});

	it("links the references written in a comment", () => {
		expect(render()).toContain('href="/verses/gn/1#2"');
	});

	it("closes with the chapter address, the date and the opinion notice", () => {
		const footer = textOf(
			render().match(/<footer[\s\S]*<\/footer>/)?.[0] ?? "",
		);

		expect(footer).toContain("https://exemplo.test/verses/gn/1");
		expect(footer).toContain("Gerado em 07/12/2026.");
		expect(footer).toContain(
			"Os comentários são opiniões dos autores e não refletem posicionamento oficial dos mantenedores.",
		);
	});

	// When the last page fills up, the footer takes the last comment with it.
	it("does not leave the footer alone on a sheet of its own", () => {
		expect(render()).toMatch(/<footer class="[^"]*\bbreak-before-avoid\b/);
	});

	it("says whose comments these are only when there is a community", () => {
		expect(render()).not.toContain("comunidade");
		expect(
			render({ subtitle: "Somente membros da comunidade Leitores" }),
		).toContain("Somente membros da comunidade Leitores");
	});

	it("shows the empty message only when there is nothing to print", () => {
		const empty = render({ data: buildPrintableChapter(VERSES, [], null) });

		expect(empty).toContain("Este capítulo ainda não tem comentários.");
		expect(articles(empty)).toHaveLength(0);
		expect(empty).not.toContain("<h2");
		expect(render()).not.toContain("ainda não tem comentários");
	});

	it("draws the sources of a comment as the reader does", () => {
		const text = [
			'"Uma passagem inventada para este teste, citada de um livro que não há."',
			"[Fonte: Ana Reis, Quietude, p. 3]",
			"",
			"Como diz Rute Nunes em [Fonte: Recomeços, p. 4], a espera ensina.",
			"[Fonte: Atlas Inventado]",
		].join("\n");
		const data = buildPrintableChapter(
			VERSES,
			[comment({ _id: "sourced", text })],
			null,
		);
		const html = render({ data });

		expect(html).toContain(
			renderToStaticMarkup(<CommentText text={text} bookReference="gn 1:1" />),
		);
		expect(
			Array.from(html.matchAll(/data-placement="(\w+)"/g), (m) => m[1]),
		).toEqual(["attached", "inline", "line"]);
		expect(html).toContain('data-testid="comment-quote"');
	});

	// The sheet is always white: the page forces the light theme.
	it("has no dark-theme classes of its own", () => {
		expect(render()).not.toContain("dark:");
	});
});
