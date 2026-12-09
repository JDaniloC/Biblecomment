import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BookNavProvider } from "@/contexts/BookNavContext";
import GroupNotFound from "./not-found";

vi.mock("@/lib/auth", () => ({ auth: () => Promise.resolve(null) }));
vi.mock("next/navigation", () => ({
	usePathname: () => "/communities/nao-existe",
	useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

describe("the address of a group that is not there", () => {
	it("says so and leads to the list of groups", async () => {
		const html = renderToStaticMarkup(
			<BookNavProvider>{await GroupNotFound()}</BookNavProvider>,
		);

		expect(html).toContain("Grupo não encontrado");
		expect(html).toContain(
			"Este grupo não existe mais ou o endereço está errado.",
		);
		expect(html).toMatch(
			/<a [^>]*href="\/communities"[^>]*>Ver os grupos<\/a>/,
		);
		expect(html).toContain('data-testid="header-books-button"');
	});

	it("renders without the root layout's providers, leaving the header out", async () => {
		const html = renderToStaticMarkup(await GroupNotFound());

		expect(html).toContain("Grupo não encontrado");
		expect(html).not.toContain("<header");
	});
});
