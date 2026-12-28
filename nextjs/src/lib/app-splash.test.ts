import { describe, expect, it } from "vitest";
import {
	shouldShowAppSplash,
	SPLASH_PRE_PAINT,
	type SplashDecisionInput,
} from "./app-splash";

function input(
	overrides: Partial<SplashDecisionInput> = {},
): SplashDecisionInput {
	return {
		standalone: false,
		referrer: "",
		search: "",
		pathname: "/",
		alreadyPlayed: false,
		reducedMotion: false,
		...overrides,
	};
}

describe("shouldShowAppSplash", () => {
	it("shows on standalone launch when not yet played in this session", () => {
		expect(shouldShowAppSplash(input({ standalone: true }))).toBe(true);
	});

	it("shows when opened from the Android TWA package referrer", () => {
		expect(
			shouldShowAppSplash(
				input({ referrer: "android-app://br.com.biblecomment.app/" }),
			),
		).toBe(true);
	});

	it("skips when it already played in the current session", () => {
		expect(
			shouldShowAppSplash(input({ standalone: true, alreadyPlayed: true })),
		).toBe(false);
	});

	it("stays off in a regular browser tab", () => {
		expect(shouldShowAppSplash(input())).toBe(false);
		expect(
			shouldShowAppSplash(
				input({ referrer: "https://www.google.com/search?q=biblia" }),
			),
		).toBe(false);
	});

	it("plays in any browser when ?splash=1 is present, even if already played", () => {
		expect(
			shouldShowAppSplash(
				input({ search: "?splash=1", alreadyPlayed: true }),
			),
		).toBe(true);
	});

	it("never plays when reduced motion is preferred", () => {
		expect(
			shouldShowAppSplash(
				input({ standalone: true, search: "?splash=1", reducedMotion: true }),
			),
		).toBe(false);
	});

	it("never plays on print pages", () => {
		expect(
			shouldShowAppSplash(
				input({
					standalone: true,
					search: "?splash=1",
					pathname: "/verses/gn/1/imprimir",
				}),
			),
		).toBe(false);
	});
});

describe("SPLASH_PRE_PAINT", () => {
	it("avoids regex lookbehind so Safari < 16.4 can parse it", () => {
		expect(SPLASH_PRE_PAINT).not.toMatch(/\(\?<[=!]/);
	});
});
