import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BUTTON_VARIANTS } from "./Button";
import { InstallBannerView } from "./InstallBanner";

vi.mock("next-auth/react", () => ({
	useSession: () => ({ data: null, status: "unauthenticated" }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const STORE = "https://play.google.com/store/apps/details?id=com.example.app";
const HELP = "Adicionar à tela inicial";

function render(over: Partial<ComponentProps<typeof InstallBannerView>>) {
	return renderToStaticMarkup(
		createElement(InstallBannerView, {
			storeUrl: null,
			canPrompt: false,
			helpOpen: false,
			onInstall: () => undefined,
			onToggleHelp: () => undefined,
			onStoreClick: () => undefined,
			onDismiss: () => undefined,
			...over,
		}),
	);
}

describe("InstallBannerView", () => {
	it("links to the store, in the shared primary colours, when it has a store URL", () => {
		const html = render({ storeUrl: STORE });

		expect(html).toContain(`href="${STORE}"`);
		// Button.test.tsx holds that variant to 4.5:1, hover included.
		expect(html).toContain(BUTTON_VARIANTS.primary);
		expect(html).toContain("Bible Comment está na Play Store.");
		expect(html).not.toContain(HELP);
	});

	it("offers Instalar when the browser can show its own dialog", () => {
		const html = render({ canPrompt: true });

		expect(html).toMatch(/<button[^>]*>Instalar<\/button>/);
		expect(html).toContain("Instale o Bible Comment no celular.");
		expect(html).not.toContain(HELP);
	});

	it("offers instructions, closed at first, when it cannot", () => {
		const html = render({});

		expect(html).toMatch(
			/<button[^>]*aria-expanded="false"[^>]*aria-controls="install-banner-help"[^>]*>Como instalar<\/button>/,
		);
		expect(html).toMatch(/<p id="install-banner-help" hidden=""/);
		expect(html).toContain(HELP);
	});

	it("shows the instructions once opened", () => {
		const html = render({ helpOpen: true });

		expect(html).toContain('aria-expanded="true"');
		expect(html).not.toContain('hidden=""');
	});

	it("is a named landmark with a named close button", () => {
		const html = render({});

		expect(html).toContain('<aside aria-label="Instalar o aplicativo"');
		expect(html).toContain('aria-label="Dispensar sugestão de instalação"');
		expect(html).toContain('<span aria-hidden="true">✕</span>');
	});
});
