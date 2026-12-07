import { describe, expect, it } from "vitest";
import {
	SNOOZE_MS,
	isAndroidBrowser,
	isOwnAppReferrer,
	shouldSuggestInstall,
} from "./install-banner";

// Invented strings in the shape each browser sends.
const CHROME = "Chrome/126.0.0.0 Mobile Safari/537.36";
const android = (device: string, tail = CHROME) =>
	`Mozilla/5.0 (Linux; Android 13; ${device}) AppleWebKit/537.36 (KHTML, like Gecko) ${tail}`;

const ANDROID_CHROME = android("Pixel 7");
const WEBVIEW = android("Pixel 7; wv", `Version/4.0 ${CHROME}`);

const SHOWN = {
	"Android Chrome": ANDROID_CHROME,
	"Firefox for Android":
		"Mozilla/5.0 (Android 13; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0",
	"Samsung Internet": android(
		"SAMSUNG SM-A000X",
		`SamsungBrowser/25.0 ${CHROME}`,
	),
	// A phone brand, not a bot.
	"a CUBOT phone": android("CUBOT X70"),
};

const HIDDEN = {
	Windows:
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
	Mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
	iPhone:
		"Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
	iPad: "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
	"Googlebot smartphone": android(
		"Nexus 5X",
		`${CHROME} (compatible; Googlebot/2.1; +http://www.google.com/bot.html)`,
	),
	// Only the versions that name themselves: today's Lighthouse sends a plain
	// phone string, which nothing can tell from a visitor.
	"an older Lighthouse": android("moto g power", `${CHROME} Chrome-Lighthouse`),
	"Google-InspectionTool": android(
		"Nexus 5X",
		`${CHROME} (compatible; Google-InspectionTool/1.0;)`,
	),
	"the Bible Comment app": `${WEBVIEW} BiblecommentApp/0.1.0 (Android; Capacitor)`,
};

const NOW = Date.UTC(2026, 0, 31);
const DAY = 24 * 60 * 60 * 1000;

const base = {
	userAgent: ANDROID_CHROME,
	inApp: false,
	installed: false,
	dismissedAt: null,
	now: NOW,
	pathname: "/",
	unverifiedEmail: false,
	storeUrl: null,
};

const suggests = (over: Partial<Parameters<typeof shouldSuggestInstall>[0]>) =>
	shouldSuggestInstall({ ...base, ...over });

describe("shouldSuggestInstall", () => {
	it.each(Object.entries(SHOWN))("suggests on %s", (_, userAgent) => {
		expect(suggests({ userAgent })).toBe(true);
	});

	it.each(Object.entries(HIDDEN))("stays quiet on %s", (_, userAgent) => {
		expect(suggests({ userAgent })).toBe(false);
	});

	it("stays quiet inside the app and once installed", () => {
		expect(suggests({ inApp: true })).toBe(false);
		expect(suggests({ installed: true })).toBe(false);
	});

	it.each([
		"/login",
		"/register",
		"/forgot-password",
		"/reset-password",
		"/verify-email",
		"/offline",
		"/leitura-offline",
	])("stays quiet on %s and below it", (route) => {
		expect(suggests({ pathname: route })).toBe(false);
		expect(suggests({ pathname: `${route}/abc` })).toBe(false);
	});

	it.each(["/", "/verses/gn/1", "/offline-bible"])(
		"suggests on %s",
		(pathname) => {
			expect(suggests({ pathname })).toBe(true);
		},
	);

	it("stays quiet for someone whose e-mail is still unverified", () => {
		expect(suggests({ unverifiedEmail: true })).toBe(false);
	});

	it("needs a store link inside an embedded browser, which cannot install", () => {
		const embedded = [
			WEBVIEW,
			`${ANDROID_CHROME} Instagram 300.0.0.0.0 Android`,
			`${ANDROID_CHROME} [FB_IAB/FB4A;FBAV/400.0.0.0.0;]`,
		];
		for (const userAgent of embedded) {
			expect(suggests({ userAgent })).toBe(false);
			expect(
				suggests({
					userAgent,
					storeUrl:
						"https://play.google.com/store/apps/details?id=com.example.app",
				}),
			).toBe(true);
		}
	});

	it("keeps a dismissal for 30 days", () => {
		expect(SNOOZE_MS).toBe(30 * DAY);
		expect(suggests({ dismissedAt: String(NOW) })).toBe(false);
		expect(suggests({ dismissedAt: String(NOW - 29 * DAY) })).toBe(false);
		expect(suggests({ dismissedAt: String(NOW - 30 * DAY) })).toBe(true);
	});

	it("does not count an unreadable date as a dismissal", () => {
		expect(suggests({ dismissedAt: "abc" })).toBe(true);
		expect(suggests({ dismissedAt: null })).toBe(true);
	});
});

describe("isAndroidBrowser", () => {
	it("tells an Android browser from a bot that calls itself Android", () => {
		expect(isAndroidBrowser(ANDROID_CHROME)).toBe(true);
		expect(isAndroidBrowser(HIDDEN["Googlebot smartphone"])).toBe(false);
		expect(isAndroidBrowser(HIDDEN.Windows)).toBe(false);
	});
});

describe("isOwnAppReferrer", () => {
	it("recognises only this app's package", () => {
		expect(isOwnAppReferrer("android-app://br.com.biblecomment.app")).toBe(
			true,
		);
		expect(isOwnAppReferrer("android-app://br.com.biblecomment.app/")).toBe(
			true,
		);
		expect(isOwnAppReferrer("android-app://com.example.mail")).toBe(false);
		expect(isOwnAppReferrer("")).toBe(false);
	});
});
