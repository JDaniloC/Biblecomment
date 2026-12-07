import { isValidElement, type MouseEvent, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CommentText } from "./CommentText";

// Invented sentences: nothing here comes from a real comment.
const SENTENCE =
	'Compare com o v. 2 e leia "Gn 2:1" & <depois>.\nA nota está na p. 860.';

const MARK = '<mark class="bg-brand-soft text-inherit rounded px-0.5">';

const render = (props: Partial<Parameters<typeof CommentText>[0]> = {}) =>
	renderToStaticMarkup(
		<CommentText text={SENTENCE} bookReference="Gn 1:1" {...props} />,
	);

const hrefs = (html: string) =>
	[...html.matchAll(/ href="([^"]*)"/g)].map((match) => match[1]);

const textContent = (html: string) =>
	html
		.replace(/<[^>]*>/g, "")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&#x27;/g, "'")
		.replace(/&amp;/g, "&");

const around = (text: string) => ({
	start: SENTENCE.indexOf(text),
	end: SENTENCE.indexOf(text) + text.length,
});

describe("CommentText", () => {
	it("links each reference to its verse and leaves other numbers alone", () => {
		const html = render();

		expect(hrefs(html)).toEqual(["/verses/gn/1#2", "/verses/gn/2#1"]);
		expect(html).toContain('title="Gn 1:2"');
		expect(html).toContain('data-testid="bible-ref"');
	});

	it("keeps a reference on one line", () => {
		const links = render().match(/<a [^>]*>/g) ?? [];

		expect(links).toHaveLength(2);
		for (const link of links) expect(link).toContain("whitespace-nowrap");
	});

	// Discussion highlights are stored as character offsets into the comment.
	it.each([
		["no highlight", undefined],
		["a highlight", around("o v. 2 e leia")],
		["a highlight cutting a link", around("2 e leia")],
	])("emits exactly the characters of the text with %s", (_, highlight) => {
		expect(textContent(render({ highlight }))).toBe(SENTENCE);
	});

	it("is plain text when there is nothing to link", () => {
		expect(render({ text: "Uma frase sem citação." })).toBe(
			"Uma frase sem citação.",
		);
	});

	it("without a known passage, links only references that name the book", () => {
		expect(hrefs(render({ bookReference: "" }))).toEqual(["/verses/gn/2#1"]);
	});

	it("marks an excerpt that holds a link with a single <mark>", () => {
		const html = render({ highlight: around("o v. 2 e leia") });

		expect(html.split("<mark")).toHaveLength(2);
		expect(html).toMatch(
			new RegExp(`${MARK}o <a [^>]*>v\\. 2</a> e leia</mark>`),
		);
	});

	it("keeps both the link and the mark when the excerpt cuts a reference", () => {
		const html = render({ highlight: around("2 e leia") });

		expect(hrefs(html)).toEqual(["/verses/gn/1#2", "/verses/gn/2#1"]);
		expect(html).toMatch(
			new RegExp(`<a [^>]*>v\\. ${MARK}2</mark></a>${MARK} e leia</mark>`),
		);
	});

	it("marks plain text when the excerpt touches no link", () => {
		expect(render({ highlight: around("A nota") })).toContain(
			`${MARK}A nota</mark> está na p. 860.`,
		);
	});

	it.each([
		{ start: 5 },
		{ end: 5 },
		{ start: 5, end: 5 },
		{ start: -1, end: 5 },
		{ start: 0, end: SENTENCE.length + 1 },
	])("ignores an impossible excerpt %o", (highlight) => {
		expect(render({ highlight })).not.toContain("<mark");
	});
});

interface LinkProps {
	href: string;
	prefetch?: boolean;
	onClick?: (event: MouseEvent) => void;
}

function linksIn(node: ReactNode): LinkProps[] {
	if (Array.isArray(node)) return node.flatMap(linksIn);
	if (!isValidElement<LinkProps & { children?: ReactNode }>(node)) return [];
	const own = node.props.href ? [node.props] : [];
	return [...own, ...linksIn(node.props.children)];
}

const click = (modifiers: Partial<MouseEvent> = {}) =>
	({
		button: 0,
		preventDefault: vi.fn(),
		...modifiers,
	}) as unknown as MouseEvent;

describe("CommentText links", () => {
	const links = (
		onReference?: Parameters<typeof CommentText>[0]["onReference"],
	) =>
		linksIn(
			CommentText({ text: SENTENCE, bookReference: "Gn 1:1", onReference }),
		);

	// A page full of comments must not fetch every cited chapter.
	it("does not prefetch, and has no click handler a server page could not pass", () => {
		for (const link of links()) {
			expect(link.prefetch).toBe(false);
			expect(link.onClick).toBeUndefined();
		}
	});

	it.each([
		[true, 1],
		[false, 0],
	])(
		"when the screen handles it (%s), cancels navigation %i time(s)",
		(handled, times) => {
			const onReference = vi.fn(() => handled);
			const event = click();

			links(onReference)[0].onClick?.(event);

			expect(onReference).toHaveBeenCalledWith(
				expect.objectContaining({ abbrev: "gn", chapter: 1, verse: 2 }),
			);
			expect(event.preventDefault).toHaveBeenCalledTimes(times);
		},
	);

	it.each([
		{ metaKey: true },
		{ ctrlKey: true },
		{ shiftKey: true },
		{ button: 1 },
	])("leaves %o to the browser, so a new tab still opens", (modifiers) => {
		const onReference = vi.fn(() => true);
		const event = click(modifiers);

		links(onReference)[0].onClick?.(event);

		expect(onReference).not.toHaveBeenCalled();
		expect(event.preventDefault).not.toHaveBeenCalled();
	});
});

describe("CommentText sources", () => {
	const QUOTED =
		'"A esperança inventada não decepciona." [Fonte: Ana Reis, Quietude, p. 3]';
	const SOURCED = [
		"Escrevo isto para o teste.",
		QUOTED,
		"",
		"Como diz Rute em [Fonte: Recomeços [Ed. Azul], p. 4], a espera ensina.",
		"[Fonte: Título inventado",
		"Canal Inventado].",
	].join("\n");

	const between = (text: string, first: string, last: string) => ({
		start: text.indexOf(first),
		end: text.indexOf(last) + last.length,
	});

	const marked = (html: string) =>
		[...html.matchAll(/<mark[^>]*>([\s\S]*?)<\/mark>/g)]
			.map((match) => textContent(match[1]))
			.join("");

	const elements = (html: string, testId: string) =>
		[...html.matchAll(/<(\w+) [^>]*>/g)]
			.map((match) => match[0])
			.filter((tag) => tag.includes(`data-testid="${testId}"`));

	it.each([
		["no highlight", undefined],
		[
			"a highlight from the quotation into its source",
			between(SOURCED, "não decepciona", "Ana Re"),
		],
		[
			"a highlight from inside the syntax to inside a band",
			between(SOURCED, "nte: Ana", "Título"),
		],
		["a highlight of everything", { start: 0, end: SOURCED.length }],
	])("keeps every character, with %s", (_, highlight) => {
		const html = render({ text: SOURCED, highlight });

		expect(textContent(html)).toBe(SOURCED);
		expect(marked(html)).toBe(
			highlight ? SOURCED.slice(highlight.start, highlight.end) : "",
		);
	});

	it("draws a bar over a quotation and bands elsewhere", () => {
		const html = render({ text: SOURCED });

		expect(elements(html, "comment-quote")).toHaveLength(1);
		expect(elements(html, "comment-quote")[0]).toContain("border-accent");
		expect(
			elements(html, "comment-source").map((tag) => [
				tag.slice(1, tag.indexOf(" ")),
				/data-placement="(\w+)"/.exec(tag)?.[1],
			]),
		).toEqual([
			["cite", "attached"],
			["span", "inline"],
			["span", "line"],
		]);
	});

	// The containers are paragraphs, which allow neither.
	it("uses only elements a paragraph may hold", () => {
		expect(render({ text: SOURCED })).not.toMatch(/<(div|blockquote|p)[ >]/);
	});

	it("keeps the marker's syntax for screen readers and copying", () => {
		const html = render({ text: "Uma. [Fonte: Obra]" });

		expect(html).toContain(
			'<span class="sr-only whitespace-pre!">[Fonte: </span>',
		);
		expect(html).toContain('<span class="sr-only whitespace-pre!">]</span>');
	});

	// A clamped preview paints block spans over each other in older WebKit.
	it("flattens every block inside a clamped preview", () => {
		const html = render({ text: SOURCED });
		const flat = "in-[:is(.line-clamp-2,.line-clamp-4,.line-clamp-6)]:inline";

		for (const tag of [
			...elements(html, "comment-quote"),
			...elements(html, "comment-source").filter(
				(source) => !source.includes('data-placement="inline"'),
			),
		]) {
			expect(tag).toContain(flat);
		}
	});

	it("spaces a bar or a band away from the text around it", () => {
		const [only] = elements(
			render({ text: "[Fonte: Obra]" }),
			"comment-source",
		);
		const [middle] = elements(
			render({ text: "Antes.\n[Fonte: Obra]\nDepois." }),
			"comment-source",
		);

		expect(only).not.toMatch(/ m[tb]-1\.5/);
		expect(middle).toContain("mt-1.5");
		expect(middle).toContain("mb-1.5");
	});

	// "cap. 3" in a source is a chapter of the cited book, not of this one.
	it("links in a source only the references that name their book", () => {
		const text = "Veja o v. 2.\n[Fonte: Obra Inventada, cap. 3, sobre Gn 2:1]";

		expect(hrefs(render({ text }))).toEqual([
			"/verses/gn/1#2",
			"/verses/gn/2#1",
		]);
		expect(hrefs(render({ text: "Obra Inventada, cap. 3" }))).toEqual([
			"/verses/gn/3",
		]);
	});

	// Nor is it a chapter of a book the comment named before the source.
	it("does not carry a book named in the prose into a source", () => {
		const text = "Veja o cap. 4 de Daniel.\n[Fonte: Obra Inventada, cap. 4]";

		expect(hrefs(render({ text }))).toEqual(["/verses/dn/4"]);
	});
});
