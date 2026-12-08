import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LogoQuotes } from "./Logo";

const read = (path: string) =>
	readFileSync(new URL(path, import.meta.url), "utf8");
const logo = read("../../public/assets/logo.svg");
const css = read("../app/globals.css");

const attribute = (tag: string, name: string) =>
	tag.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? "";

const shapesOf = (svg: string) =>
	(svg.match(/<path[^>]*>/g) ?? []).map((tag) => ({
		fill: attribute(tag, "fill"),
		data: attribute(tag, "d"),
	}));

const CANVAS_HEIGHT = Number(attribute(logo, "viewBox").split(" ")[3]);

/**
 * The points of a path written with absolute M, L, H, V and C, as the logo is
 * (its shapes are drawn upside down and flipped by their transform).
 */
function points(data: string) {
	const found: [number, number][] = [];
	let [across, down] = [0, 0];
	for (const [, command, args] of data.matchAll(/([MLHVCZ])([^MLHVCZ]*)/g)) {
		const numbers = (args.match(/-?[0-9.]+/g) ?? []).map(Number);
		const step = command === "H" || command === "V" ? 1 : 2;
		for (let index = 0; index < numbers.length; index += step) {
			if (command === "H") across = numbers[index];
			else if (command === "V") down = numbers[index];
			else [across, down] = [numbers[index], numbers[index + 1]];
			found.push([across, CANVAS_HEIGHT - down]);
		}
	}
	return found;
}

describe("the quotation marks of the logo", () => {
	const html = renderToStaticMarkup(<LogoQuotes />);
	const href = attribute(html.match(/<use[^>]*>/)?.[0] ?? "", "href");
	const [file, group] = href.split("#");
	const inGroup = shapesOf(
		logo.match(
			new RegExp(`<g id="${group}">([^<]*(?:<path[^>]*>[^<]*)*)</g>`),
		)?.[1] ?? "",
	);

	// /assets is cached for a year: an address already in use would give readers
	// the old file, which has no such group.
	it("are taken from the logo file, at an address of their own", () => {
		expect(file).toMatch(/^\/assets\/logo\.svg\?.+/);
	});

	// Only these, so a printed chapter does not carry the whole logo per verse.
	it("are its two gold shapes and nothing else", () => {
		expect(inGroup).toEqual(
			shapesOf(logo).filter((shape) => shape.fill === "#c4a249"),
		);
		expect(inGroup).toHaveLength(2);
	});

	it("are framed with no room to spare", () => {
		const all = inGroup.flatMap((shape) => points(shape.data));
		const across = all.map(([first]) => first);
		const down = all.map(([, second]) => second);
		const [left, top, width, height] = attribute(html, "viewBox")
			.split(" ")
			.map(Number);
		const spare = [
			Math.min(...across) - left,
			Math.min(...down) - top,
			left + width - Math.max(...across),
			top + height - Math.max(...down),
		];

		expect(spare.filter((room) => !(room >= 0 && room <= 2))).toEqual([]);
	});
});

describe("the colours of the logo", () => {
	it("are the two the theme names", () => {
		const token = (name: string) =>
			css.match(new RegExp(`--color-${name}: *(#[0-9a-f]{6});`))?.[1];

		expect(new Set(shapesOf(logo).map((shape) => shape.fill))).toEqual(
			new Set([token("logo-navy"), token("logo-gold")]),
		);
	});
});
