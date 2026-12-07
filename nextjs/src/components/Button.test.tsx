import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
	BUTTON_SIZES,
	BUTTON_VARIANTS,
	Button,
	buttonClass,
	type ButtonVariant,
} from "./Button";

describe("Button", () => {
	const render = (props: Parameters<typeof Button>[0]) =>
		renderToStaticMarkup(createElement(Button, props));

	it("joins the variant colours, the size and the caller's own classes", () => {
		expect(
			buttonClass({ variant: "primary", size: "md", className: "transition" }),
		).toBe(`${BUTTON_VARIANTS.primary} ${BUTTON_SIZES.md} transition`);
	});

	// A filled button that darkens under the mouse reads as clickable.
	it.each(["primary", "danger", "success", "warning", "highlight"] as const)(
		"keeps a disabled %s button still on hover",
		(variant) => {
			const hovers = BUTTON_VARIANTS[variant]
				.split(" ")
				.filter((token) => token.includes("hover:"));

			expect(hovers.length).toBeGreaterThan(0);
			expect(hovers.every((t) => t.startsWith("not-disabled:"))).toBe(true);
		},
	);

	it("behaves like a native button: no forced type, props pass through", () => {
		const html = render({ variant: "primary", disabled: true, children: "Ok" });
		expect(html).toMatch(/^<button [^>]*disabled=""[^>]*>Ok<\/button>$/);
		expect(html).not.toContain("type=");
		expect(render({ variant: "primary", type: "submit" })).toContain(
			'type="submit"',
		);
	});
});

// ---------- contrast of the shared colours (WCAG AA, light and dark) ----------

type Rgba = [number, number, number, number];

const read = (path: string) =>
	readFileSync(new URL(path, import.meta.url), "utf8");

function oklch(l: number, c: number, h: number): Rgba {
	const labA = c * Math.cos((h * Math.PI) / 180);
	const labB = c * Math.sin((h * Math.PI) / 180);
	const long = (l + 0.3963377774 * labA + 0.2158037573 * labB) ** 3;
	const medium = (l - 0.1055613458 * labA - 0.0638541728 * labB) ** 3;
	const short = (l - 0.0894841775 * labA - 1.291485548 * labB) ** 3;
	const [r, g, bl] = [
		4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
		-1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
		-0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
	].map((v) => {
		const srgb = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
		return Math.min(1, Math.max(0, srgb)) * 255;
	});
	return [r, g, bl, 1];
}

function parseColor(value: string): Rgba | null {
	const trimmed = value.trim();
	const hex = trimmed.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1];
	if (hex) {
		const full = hex.length === 3 ? [...hex].map((x) => x + x).join("") : hex;
		const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
		return [r, g, b, 1];
	}
	const rgb = trimmed.match(/^rgba?\(([^)]+)\)$/)?.[1];
	if (rgb) {
		const [r, g, b, a = 1] = rgb.split(",").map(Number);
		return [r, g, b, a];
	}
	const ok = trimmed.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)/);
	if (ok) {
		return oklch(
			ok[2] ? Number(ok[1]) / 100 : Number(ok[1]),
			Number(ok[3]),
			Number(ok[4]),
		);
	}
	return null;
}

function tokens(css: string, into: Record<string, Rgba>) {
	for (const [, name, value] of css.matchAll(/--color-([\w-]+):\s*([^;]+);/g)) {
		const color = parseColor(value);
		if (color) into[name] = color;
	}
	return into;
}

const globals = read("../app/globals.css");
const darkBlocks = [...globals.matchAll(/^\.dark\s*\{([^}]*)\}/gm)]
	.map((m) => m[1])
	.join("\n");
const light = tokens(
	globals.replace(/^\.dark\s*\{[^}]*\}/gm, ""),
	tokens(read("../../node_modules/tailwindcss/theme.css"), {
		white: [255, 255, 255, 1],
		black: [0, 0, 0, 1],
		transparent: [0, 0, 0, 0],
	}),
);
const dark = tokens(darkBlocks, { ...light });

const PAGE = { light: "#ffffff", dark: "#0f172a" } as const;
// Lowest to highest precedence: `hover:` beats `dark:` on specificity.
const STATES = {
	light: ["light", [""]],
	"light hover": ["light", ["", "hover"]],
	dark: ["dark", ["", "dark"]],
	"dark hover": ["dark", ["", "dark", "hover", "dark:hover"]],
} as const;

const over = (top: Rgba, bottom: Rgba): Rgba => [
	top[0] * top[3] + bottom[0] * (1 - top[3]),
	top[1] * top[3] + bottom[1] * (1 - top[3]),
	top[2] * top[3] + bottom[2] * (1 - top[3]),
	1,
];

function luminance(c: Rgba) {
	const [r, g, b] = c.slice(0, 3).map((v) => {
		const srgb = v / 255;
		return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast between text and background that `classes` produce in `state`. */
function contrast(classes: string, state: keyof typeof STATES) {
	const [theme, layers] = STATES[state];
	const palette = theme === "dark" ? dark : light;
	const page = parseColor(PAGE[theme]) as Rgba;
	let bg: Rgba | undefined;
	let fg: Rgba | undefined;
	let opacity = 1;

	const colour = (utility: string, prefix: "bg" | "text") => {
		const match = utility.match(
			new RegExp(`^${prefix}-([a-z0-9-]+)(?:/(\\d+))?$`),
		);
		const base = match && palette[match[1]];
		if (!base) return undefined;
		const alpha = match[2] ? Number(match[2]) / 100 : 1;
		return [base[0], base[1], base[2], base[3] * alpha] as Rgba;
	};

	for (const layer of layers) {
		for (const token of classes.split(/\s+/)) {
			// The states measured here are all of an enabled button.
			const parts = token.replace(/^not-disabled:/, "").split(":");
			const utility = parts.pop() as string;
			if (parts.join(":") !== layer) continue;
			bg = colour(utility, "bg") ?? bg;
			fg = colour(utility, "text") ?? fg;
			const faded = utility.match(/^opacity-(\d+)$/);
			if (faded) opacity = Number(faded[1]) / 100;
		}
	}

	const surface = bg ? over(bg, page) : page;
	if (!fg) throw new Error(`no text colour in "${classes}" (${state})`);
	// `opacity-*` fades the whole button into the page behind it.
	const fade = (c: Rgba) => over([c[0], c[1], c[2], opacity], page);
	const [hi, lo] = [
		luminance(fade(over(fg, surface))),
		luminance(fade(surface)),
	].sort((a, b) => b - a);
	return (hi + 0.05) / (lo + 0.05);
}

const failing = (classes: string) =>
	(Object.keys(STATES) as (keyof typeof STATES)[])
		.map((state) => [state, contrast(classes, state)] as const)
		.filter(([, ratio]) => ratio < 4.5)
		.map(([state, ratio]) => `${state}: ${ratio.toFixed(2)}`);

describe("shared button colours reach 4.5:1", () => {
	it.each(Object.keys(BUTTON_VARIANTS) as ButtonVariant[])(
		"variant %s",
		(variant) => {
			expect(failing(BUTTON_VARIANTS[variant])).toEqual([]);
		},
	);

	// Tabs, menus and rows keep their own shape and borrow these two colours,
	// including over the grey they paint on hover.
	it.each(["text-accent", "text-muted"])("token %s", (token) => {
		expect(failing(token)).toEqual([]);
		expect(failing(`${token} bg-slate-100 dark:bg-slate-800`)).toEqual([]);
		expect(failing(`${token} bg-brand/10`)).toEqual([]);
	});
});
