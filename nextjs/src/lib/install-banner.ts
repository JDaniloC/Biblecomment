/**
 * Who is offered to install the app (#264). Pure rules; InstallBanner reads the
 * browser and renders.
 */

export const DISMISSED_KEY = "bc:install-banner-dismissed-at"; // ms timestamp
export const INSTALLED_KEY = "bc:install-banner-installed"; // "1"
export const IN_APP_KEY = "bc:in-app"; // sessionStorage: this tab is the app
export const SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;

// This module ships on every page: no regex lookbehind, which Safari before
// 16.4 fails to parse, taking the whole app down with it.
const BOT =
	/bot|crawl|spider|lighthouse|inspectiontool|googleother|mediapartners|facebookexternalhit|headlesschrome/i;
// WebView, Instagram and Facebook: no "add to home screen" menu.
const EMBEDDED = /; wv\)|FBAN|FBAV|FB_IAB|Instagram/;

const OWN_APP_REFERRER = "android-app://br.com.biblecomment.app";

const HIDDEN_ROUTES = [
	"/login",
	"/register",
	"/forgot-password",
	"/reset-password",
	"/verify-email",
	"/offline",
	"/leitura-offline",
];

/** An Android browser used by a person: not a bot, not our own app shell. */
export function isAndroidBrowser(ua: string): boolean {
	return (
		/Android/i.test(ua) &&
		// Cubot is an Android phone brand, not a bot.
		!BOT.test(ua.replace(/cubot/gi, "")) &&
		!ua.includes("BiblecommentApp")
	);
}

export function isOwnAppReferrer(referrer: string): boolean {
	return referrer.startsWith(OWN_APP_REFERRER);
}

export function shouldSuggestInstall(c: {
	userAgent: string;
	inApp: boolean;
	installed: boolean;
	dismissedAt: string | null;
	now: number;
	pathname: string;
	unverifiedEmail: boolean;
	storeUrl: string | null;
}): boolean {
	if (!isAndroidBrowser(c.userAgent)) return false;
	if (c.inApp || c.installed || c.unverifiedEmail) return false;
	// An embedded browser cannot install the site, but can follow a store link.
	if (EMBEDDED.test(c.userAgent) && !c.storeUrl) return false;
	// A missing date counts from 1970 and an unreadable one gives NaN: neither
	// is a dismissal.
	if (c.now - Number(c.dismissedAt) < SNOOZE_MS) return false;
	return !HIDDEN_ROUTES.some(
		(route) => c.pathname === route || c.pathname.startsWith(`${route}/`),
	);
}
