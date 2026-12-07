import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CitationList, CitedInSection } from "./CitedInSection";
import type { VerseCitation } from "@/lib/citations";

// The service reaches the server actions, which need a running app.
vi.mock("@/services/comments", () => ({ commentsService: {} }));

// Invented sentences: nothing here comes from a real comment.
const ON_A_VERSE: VerseCitation = {
	commentId: "c1",
	username: "alice",
	abbrev: "gn",
	chapter: 3,
	verse: 1,
	excerpt: {
		before: "Como já vimos em ",
		match: "Gn 1:2",
		after: ", era nova.",
	},
};

const ON_THE_OVERVIEW: VerseCitation = {
	commentId: "c2",
	username: "bob",
	abbrev: "gn",
	chapter: 1,
	excerpt: {
		before: "A abertura (",
		match: "vv. 1-3",
		after: ") prepara <isto>.",
	},
};

const render = (
	citations = [ON_A_VERSE, ON_THE_OVERVIEW],
	className?: string,
) =>
	renderToStaticMarkup(
		<CitationList
			citations={citations}
			className={className}
			onOpen={() => false}
		/>,
	);

const text = (html: string) => html.replace(/<[^>]*>/g, "");

describe("CitationList", () => {
	it("is titled in the singular or the plural", () => {
		expect(text(render([ON_A_VERSE]))).toMatch(/^Citado em 1 comentário(?!s)/);
		expect(text(render())).toMatch(/^Citado em 2 comentários/);
	});

	it("starts closed", () => {
		const html = render();

		expect(html).toContain('data-testid="cited-in"');
		expect(html).not.toMatch(/<details[^>]* open/);
	});

	it("links each origin and its author", () => {
		const html = render();

		expect(html).toContain('href="/verses/gn/3#1"');
		expect(html).toContain('href="/verses/gn/1"');
		expect(html).toContain('href="/u/alice"');
		expect(html).toContain('href="/u/bob"');
		expect(html.split('data-testid="citation"')).toHaveLength(3);
	});

	it("labels a verse by its reference and the overview as such", () => {
		const html = render();

		expect(html).toContain(">Gn 3:1</a>");
		expect(text(html)).toContain("Gn 1 · visão geral");
		expect(text(html)).not.toContain("Gn 3:1 · visão geral");
	});

	it("marks the citing reference inside the excerpt, with no link there", () => {
		const html = render();

		expect(html).toContain(
			'<mark class="bg-brand-soft text-inherit rounded px-0.5">Gn 1:2</mark>, era nova.',
		);
		expect(html).toContain("vv. 1-3</mark>) prepara &lt;isto&gt;.</p>");
	});

	it("lets the reading settings reach the excerpt", () => {
		// `bc-text` is what alignment, capitals and the font apply to (globals.css).
		expect(render([ON_A_VERSE])).toMatch(/<p class="bc-text [^"]*"/);
	});

	it("draws each citation as a card, like a comment's", () => {
		// `bc-card` is what takes the card colour of a coloured page (globals.css).
		const [item] = render([ON_A_VERSE]).match(/<li [^>]*>/) ?? [];

		expect(item).toMatch(/class="bc-card [^"]*\bborder-l-4\b[^"]*\bshadow-/);
		expect(item).toContain('style="border-color:#64748b"');
	});

	it("takes the spacing the reader asks for", () => {
		expect(render([ON_A_VERSE], "mb-16")).toMatch(
			/<details [^>]*class="[^"]*\bmb-16\b/,
		);
	});
});

describe("CitedInSection", () => {
	it("shows nothing before the answer arrives", () => {
		expect(
			renderToStaticMarkup(
				<CitedInSection
					abbrev="gn"
					chapter={1}
					verse={2}
					hidden={false}
					onOpen={() => false}
				/>,
			),
		).toBe("");
	});
});
