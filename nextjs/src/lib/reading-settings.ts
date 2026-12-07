/**
 * "Ajustes de leitura": what a reader can choose and how it is saved on the
 * device. Pure, with no "use client": the root layout builds its script here.
 *
 * The size is `--bc-text-scale` on <html>; everything else is a `data-bc-*`
 * attribute there, absent while it is the default. globals.css does the rest.
 */

export const TEXT_SCALE_KEY = "bc-text-scale";
export const READING_KEY = "bc:reading";

export const SCALE_STOPS = [0.85, 0.9, 1, 1.1, 1.2, 1.3, 1.4];
const MIN_SCALE = SCALE_STOPS[0];
const MAX_SCALE = SCALE_STOPS[SCALE_STOPS.length - 1];

export interface ReadingSettings {
	font: "default" | "serif" | "sans";
	width: "medium" | "narrow" | "wide";
	paper: "default" | "cream" | "sepia" | "blue";
	align: "left" | "justify";
	caps: boolean;
}

export const DEFAULT_READING: ReadingSettings = {
	font: "default",
	width: "medium",
	paper: "default",
	align: "left",
	caps: false,
};

/** The values that get stored and marked on <html>: every one but the default. */
const CHOICES = {
	font: ["serif", "sans"],
	width: ["narrow", "wide"],
	paper: ["cream", "sepia", "blue"],
	align: ["justify"],
};

const FIELDS = Object.keys(CHOICES) as (keyof typeof CHOICES)[];

/** Anything unreadable or unknown becomes the default, field by field. */
export function parseReading(raw: string | null): ReadingSettings {
	let stored: Record<string, unknown> = {};
	try {
		const value: unknown = JSON.parse(raw ?? "null");
		if (value && typeof value === "object") {
			stored = value as Record<string, unknown>;
		}
	} catch {
		// Not ours: keep the default.
	}
	const settings: Record<string, unknown> = {
		...DEFAULT_READING,
		caps: stored.caps === true,
	};
	FIELDS.forEach((field) => {
		const value = stored[field];
		if (typeof value === "string" && CHOICES[field].includes(value)) {
			settings[field] = value;
		}
	});
	return settings as unknown as ReadingSettings;
}

/** Only what differs from the default; null means there is nothing to store. */
export function serializeReading(settings: ReadingSettings): string | null {
	const chosen = Object.entries(settings).filter(
		([field, value]) =>
			value !== DEFAULT_READING[field as keyof ReadingSettings],
	);
	return chosen.length ? JSON.stringify(Object.fromEntries(chosen)) : null;
}

export function parseScale(raw: string | null): number {
	const scale = parseFloat(raw ?? "");
	if (!Number.isFinite(scale)) return 1;
	return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/** The next stop above or below; at the ends the size stays. */
export function stepScale(scale: number, direction: 1 | -1): number {
	if (direction === 1) {
		return SCALE_STOPS.find((stop) => stop > scale + 0.001) ?? MAX_SCALE;
	}
	return (
		[...SCALE_STOPS].reverse().find((stop) => stop < scale - 0.001) ?? MIN_SCALE
	);
}

/** Where the slider stands: the stop nearest to the size, which may sit between two. */
export function stopIndex(scale: number): number {
	const distance = SCALE_STOPS.map((stop) => Math.abs(stop - scale));
	return distance.indexOf(Math.min(...distance));
}

/**
 * The size the settings window is shown at: the reader's own, as far as the
 * screen has room for it (360 by 560 is what the window needs at 100%).
 */
export function windowScale(
	scale: number,
	screenWidth: number,
	screenHeight: number,
): number {
	const room = Math.min(screenWidth / 360, screenHeight / 560);
	return Math.min(scale, Math.max(1, room));
}

export function applyReading(root: HTMLElement, settings: ReadingSettings) {
	FIELDS.forEach((field) => {
		const value = settings[field];
		if (CHOICES[field].includes(value)) {
			root.setAttribute(`data-bc-${field}`, value);
		} else {
			root.removeAttribute(`data-bc-${field}`);
		}
	});
	if (settings.caps) root.setAttribute("data-bc-caps", "");
	else root.removeAttribute("data-bc-caps");
}

/**
 * Runs before the first paint, so a saved choice never flashes the default look.
 * ES5, and the size comes first: unreadable settings must not lose it.
 */
export const READING_INIT_SCRIPT = `try{var d=document.documentElement,s=parseFloat(localStorage.getItem('${TEXT_SCALE_KEY}'));if(s>=${MIN_SCALE}&&s<=${MAX_SCALE})d.style.setProperty('--bc-text-scale',String(s));var r=JSON.parse(localStorage.getItem('${READING_KEY}')),c=${JSON.stringify(CHOICES)};if(r){for(var k in c){if(c[k].indexOf(r[k])>=0)d.setAttribute('data-bc-'+k,r[k]);}if(r.caps===true)d.setAttribute('data-bc-caps','');}}catch(e){}`;
