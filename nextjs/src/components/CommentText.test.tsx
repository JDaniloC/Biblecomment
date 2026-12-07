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
