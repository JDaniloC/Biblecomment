import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BookNavProvider } from "@/contexts/BookNavContext";
import NotFound from "./not-found";

vi.mock("@/lib/auth", () => ({ auth: () => Promise.resolve(null) }));
vi.mock("next/navigation", () => ({
	usePathname: () => "/nao-existe",
	useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

describe("404 page", () => {
	// Next 15.5 renders not-found.tsx with no root layout, and so no providers,
	// for a url-encoded POST that carries a Next-Action header.
	it("renders without the root layout's providers, leaving the header out", async () => {
		const html = renderToStaticMarkup(await NotFound());

		expect(html).toContain('data-testid="not-found-card"');
		expect(html).not.toContain("<header");
	});

	it("keeps the header and its books button inside the root layout", async () => {
		const html = renderToStaticMarkup(
			<BookNavProvider>{await NotFound()}</BookNavProvider>,
		);

		expect(html).toContain('data-testid="not-found-card"');
		expect(html).toContain('data-testid="header-books-button"');
	});
});
