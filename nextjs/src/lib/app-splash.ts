import { isOwnAppReferrer } from "@/lib/install-banner";
import { isPrintPath } from "@/lib/print-chapter";

export const SPLASH_STORAGE_KEY = "bc:splash-played";
export const SPLASH_QUERY_PARAM = "splash";

export const SPLASH_TIMINGS = {
	exitStartMs: 1900,
	unmountMs: 2280,
} as const;

export interface SplashDecisionInput {
	standalone: boolean;
	referrer: string;
	search: string;
	pathname: string;
	alreadyPlayed: boolean;
	reducedMotion: boolean;
}

/**
 * Shows the entrance motion splash once per session when launched as the
 * installed app/TWA, or on demand in any browser via `?splash=1`.
 */
export function shouldShowAppSplash(input: SplashDecisionInput): boolean {
	if (input.reducedMotion || isPrintPath(input.pathname)) return false;
	const params = new URLSearchParams(input.search);
	if (params.get(SPLASH_QUERY_PARAM) === "1") return true;
	return Boolean(
		(input.standalone || isOwnAppReferrer(input.referrer)) &&
			!input.alreadyPlayed,
	);
}

/**
 * Pre-paint script (no user input, no regex lookbehind for Safari < 16.4)
 * that marks `data-bc-splash="active"` on <html> so the screen starts covered
 * before React hydrates.
 */
export const SPLASH_PRE_PAINT = `try{var p=location.pathname;var pr=/^\\/verses\\/[^/]+\\/[^/]+\\/imprimir\\/?$/.test(p);var rm=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;if(!pr&&!rm){var f=new URLSearchParams(location.search).get('${SPLASH_QUERY_PARAM}')==='1';var st=window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches;var rf=(document.referrer||'').indexOf('android-app://br.com.biblecomment.app')===0;var seen=false;try{seen=sessionStorage.getItem('${SPLASH_STORAGE_KEY}')==='1'}catch(e){}if(f||((st||rf)&&!seen)){document.documentElement.setAttribute('data-bc-splash','active')}}}catch(e){}`;

export function readSplashPlayed(): boolean {
	try {
		return sessionStorage.getItem(SPLASH_STORAGE_KEY) === "1";
	} catch {
		return false;
	}
}

export function markSplashPlayed(): void {
	try {
		sessionStorage.setItem(SPLASH_STORAGE_KEY, "1");
	} catch {
		/* private mode */
	}
}
