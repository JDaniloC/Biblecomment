import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TAG_META, TAG_ORDER } from "@/lib/tag-meta";

// The categories of the comment editors on the dark theme stay readable, drawing
// and name, selected or not (WCAG AA, 4.5:1).

const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");

type Rgb = [number, number, number];

const WHITE: Rgb = [255, 255, 255];
// Tailwind's slate-900 (the window and the cards) and slate-200 (the names).
const WINDOW: Rgb = [15, 23, 43];
const NAME: Rgb = [226, 232, 240];

const hex = (value: string) =>
	[1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as Rgb;

const over = (top: Rgb, alpha: number, bottom: Rgb) =>
	top.map((v, i) => v * alpha + bottom[i] * (1 - alpha)) as Rgb;

function luminance(colour: Rgb) {
	const [r, g, b] = colour.map((v) => {
		const srgb = v / 255;
		return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb) {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

/** The share of the category's colour in a `color-mix` of the stylesheet. */
function share(pattern: RegExp) {
	const percent = css.match(pattern)?.[1];
	if (!percent) throw new Error(`${pattern} is not in globals.css`);
	return Number(percent) / 100;
}

describe("the editors' categories on the dark theme", () => {
	const ink = () =>
		share(
			/--bc-category-ink:\s*color-mix\(in srgb, var\(--bc-category\) (\d+)%, #fff\)/,
		);
	// Prettier breaks this one over several lines.
	const fill = () =>
		share(
			/\[data-selected\][^{]*\{[^}]*background-color:\s*color-mix\(\s*in srgb,\s*var\(--bc-category\) (\d+)%,\s*transparent\s*\)/,
		);

	it.each(TAG_ORDER)("keeps %s readable, selected or not", (tag) => {
		const colour = hex(TAG_META[tag].color);
		const drawing = over(colour, ink(), WHITE);
		const selected = over(colour, fill(), WINDOW);

		expect(contrast(drawing, WINDOW)).toBeGreaterThanOrEqual(4.5);
		expect(contrast(drawing, selected)).toBeGreaterThanOrEqual(4.5);
		expect(contrast(NAME, WINDOW)).toBeGreaterThanOrEqual(4.5);
		expect(contrast(WHITE, selected)).toBeGreaterThanOrEqual(4.5);
	});

	it("leaves the light theme alone", () => {
		const selectors = [...css.matchAll(/^([^\n{}]*bc-category[^{}]*)\{/gm)].map(
			(match) => match[1].trim(),
		);

		expect(selectors.length).toBeGreaterThan(0);
		selectors.forEach((selector) => {
			expect(selector).toMatch(/^\.dark /);
		});
	});
});
