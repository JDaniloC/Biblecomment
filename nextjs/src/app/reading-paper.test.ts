import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TAG_META, getTagMetaOrNeutral } from "@/lib/tag-meta";

// The page colours of "Ajustes de leitura" stay readable (WCAG AA, 4.5:1).

const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");
const PAPERS = ["cream", "sepia", "blue"] as const;

type Rgb = [number, number, number];

function hex(value: string): Rgb {
	const digits = value.trim().match(/^#([0-9a-f]{6})$/i)?.[1];
	if (!digits) throw new Error(`not a colour: "${value}"`);
	return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16)) as Rgb;
}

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

const over = (top: Rgb, alpha: number, bottom: Rgb) =>
	top.map((v, i) => v * alpha + bottom[i] * (1 - alpha)) as Rgb;

const declaration = (block: string, name: string) => {
	const value = block.match(new RegExp(`${name}:\\s*([^;}]+)[;}]`))?.[1];
	if (!value) throw new Error(`${name} is missing`);
	const token = value.trim().match(/^var\((--color-[\w-]+)\)$/)?.[1];
	return hex(token ? declarationValue(token) : value);
};

function declarationValue(token: string) {
	const value = css.match(new RegExp(`${token}:\\s*(#[0-9a-f]{6});`, "i"))?.[1];
	if (!value) throw new Error(`${token} is missing from @theme`);
	return value;
}

function paper(name: string) {
	const block = css.match(
		new RegExp(
			`:root\\[data-bc-paper="${name}"\\]:not\\(\\.dark\\)\\s*\\{([^}]*\\})`,
		),
	)?.[1];
	if (!block) throw new Error(`no block for the paper "${name}"`);
	return {
		surfaces: {
			paper: declaration(block, "--bc-paper"),
			card: declaration(block, "--bc-card"),
			sunken: declaration(block, "--bc-sunken"),
		},
		inks: {
			muted: declaration(block, "--bc-ink-muted"),
			link: declaration(block, "--bc-link"),
			verse: hex("#1a1a1a"),
		},
	};
}

const TAG_COLOURS = [
	...new Map(
		[...Object.values(TAG_META), getTagMetaOrNeutral([])].map((meta) => [
			meta.color,
			meta.bg,
		]),
	),
];

describe.each(PAPERS)("the %s page", (name) => {
	const { surfaces, inks } = paper(name);

	it("keeps text, secondary text and links readable on every surface", () => {
		const failing = Object.entries(inks).flatMap(([ink, colour]) =>
			Object.entries(surfaces)
				.filter(([, surface]) => contrast(colour, surface) < 4.5)
				.map(([surface]) => `${ink} on ${surface}`),
		);
		expect(failing).toEqual([]);
	});

	it("keeps the darkened category labels readable over their tint", () => {
		const failing = TAG_COLOURS.flatMap(([colour, tint]) => {
			// color-mix(in srgb, colour 65%, #000)
			const label = over(hex(colour), 0.65, [0, 0, 0]);
			const alpha = Number(tint.match(/,\s*([\d.]+)\)$/)?.[1]);
			return [surfaces.paper, surfaces.card]
				.filter(
					(surface) => contrast(label, over(hex(colour), alpha, surface)) < 4.5,
				)
				.map((surface) => `${colour} on ${surface.join()}`);
		});
		expect(failing).toEqual([]);
	});

	it("keeps the character counter readable", () => {
		// Tailwind's amber-800 and red-700, which replace the 500 shades.
		[hex("#973c00"), hex("#c10007")].forEach((colour) => {
			expect(contrast(colour, surfaces.card)).toBeGreaterThanOrEqual(4.5);
		});
	});
});

describe("the page colours stay out of the dark theme", () => {
	const rules = [
		...css.matchAll(/^([^\n{}]*data-bc-paper[^{}]*)\{([^}]*)\}/gm),
	];

	it("limits every rule to the light theme", () => {
		expect(rules.length).toBeGreaterThan(PAPERS.length);
		rules.forEach(([, selector]) => {
			expect(selector).toContain(":not(.dark)");
		});
	});

	it("never writes a literal colour into a shared token", () => {
		const literal = rules.flatMap(([, , body]) =>
			[...body.matchAll(/--color-[\w-]+:\s*([^;]+);/g)]
				.map((match) => match[1].trim())
				.filter((value) => !value.startsWith("var(")),
		);
		expect(literal).toEqual([]);
	});
});
