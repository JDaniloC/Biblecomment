import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import tailwind from "@tailwindcss/postcss";
import postcss, { type AtRule, type Node } from "postcss";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// The pointer cursor is decided once, in globals.css, for the whole app.

const SRC = fileURLToPath(new URL("..", import.meta.url));

const inBaseLayer = (node: Node | undefined): boolean =>
	Boolean(node) &&
	((node?.type === "atrule" &&
		(node as AtRule).name === "layer" &&
		(node as AtRule).params === "base") ||
		inBaseLayer(node?.parent as Node | undefined));

/** Selectors that the compiled stylesheet gives `cursor: pointer` in `base`. */
async function pointerSelectors(): Promise<string> {
	const from = join(SRC, "app/globals.css");
	const result = await postcss([tailwind({ base: join(SRC, "..") })]).process(
		readFileSync(from, "utf8"),
		{ from },
	);
	const found: string[] = [];
	result.root.walkDecls("cursor", (decl) => {
		const rule = decl.parent;
		if (decl.value === "pointer" && rule?.type === "rule" && inBaseLayer(rule))
			found.push((rule as postcss.Rule).selector.replace(/\s+/g, " "));
	});
	return found.join(", ");
}

const tsxFiles = (dir: string): string[] =>
	readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return tsxFiles(path);
		return /\.tsx$/.test(path) && !/\.test\./.test(path) ? [path] : [];
	});

/** `file:line` of every button that sets the pointer cursor by itself. */
function buttonsWithOwnPointer(): string[] {
	return tsxFiles(SRC).flatMap((file) => {
		const source = ts.createSourceFile(
			file,
			readFileSync(file, "utf8"),
			ts.ScriptTarget.Latest,
			true,
			ts.ScriptKind.TSX,
		);
		const found: string[] = [];
		const visit = (node: ts.Node) => {
			if (
				(ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
				["button", "Button"].includes(node.tagName.getText()) &&
				/\bcursor-pointer\b/.test(node.attributes.getText())
			) {
				const { line } = source.getLineAndCharacterOfPosition(node.getStart());
				found.push(`${file.slice(SRC.length)}:${line + 1}`);
			}
			ts.forEachChild(node, visit);
		};
		visit(source);
		return found;
	});
}

describe("pointer cursor", () => {
	it("comes from one base rule, so any cursor-* utility still overrides it", async () => {
		const selectors = await pointerSelectors();

		expect(selectors).toContain("button:not(:disabled)");
		expect(selectors).toContain('[role="button"]:not([aria-disabled="true"])');
		expect(selectors).toContain("select:not(:disabled)");
		expect(selectors).toContain("summary");
		// Prettier may break the line right after `has(`, leaving a space there.
		expect(selectors).toMatch(/label:has\( ?input.*checkbox/);
	}, 30_000);

	it("is not set again on buttons, where it would stay on while disabled", () => {
		expect(buttonsWithOwnPointer()).toEqual([]);
		expect(
			readFileSync(join(SRC, "components/Button.tsx"), "utf8"),
		).not.toContain("cursor-pointer");
	});
});
