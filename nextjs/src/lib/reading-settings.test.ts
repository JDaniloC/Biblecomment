import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import {
	DEFAULT_READING,
	READING_INIT_SCRIPT,
	READING_KEY,
	SCALE_STOPS,
	TEXT_SCALE_KEY,
	applyReading,
	parseReading,
	parseScale,
	serializeReading,
	stepScale,
	stopIndex,
	windowScale,
	type ReadingSettings,
} from "./reading-settings";

const CHOICES: Partial<ReadingSettings>[] = [
	{ font: "serif" },
	{ font: "sans" },
	{ width: "narrow" },
	{ width: "wide" },
	{ paper: "cream" },
	{ paper: "sepia" },
	{ paper: "blue" },
	{ align: "justify" },
	{ caps: true },
	{ font: "sans", width: "wide", paper: "blue", align: "justify", caps: true },
];

/** Enough of `<html>` to see what gets written on it. */
function fakeRoot() {
	const attributes: Record<string, string> = {};
	const style: Record<string, string> = {};
	const element = {
		setAttribute: (name: string, value: string) => {
			attributes[name] = value;
		},
		removeAttribute: (name: string) => {
			Reflect.deleteProperty(attributes, name);
		},
		style: {
			setProperty: (name: string, value: string) => {
				style[name] = value;
			},
		},
	};
	return { attributes, style, element };
}

function applied(settings: ReadingSettings) {
	const root = fakeRoot();
	applyReading(root.element as unknown as HTMLElement, settings);
	return root.attributes;
}

/** The inline script of the layout, run the way the browser would. */
function runInitScript(storage: Record<string, string> | "refused") {
	const root = fakeRoot();
	runInNewContext(READING_INIT_SCRIPT, {
		localStorage: {
			getItem: (key: string) => {
				if (storage === "refused") throw new Error("SecurityError");
				return storage[key] ?? null;
			},
		},
		document: { documentElement: root.element },
	});
	return root;
}

describe("parseReading", () => {
	it.each([null, "", "{", "null", "5", '"serif"', "[]", "{}"])(
		"reads %j as the default look",
		(raw) => {
			expect(parseReading(raw)).toEqual(DEFAULT_READING);
		},
	);

	it("falls back field by field on values it does not know", () => {
		expect(
			parseReading(
				'{"font":"comic","width":"huge","paper":"black","align":"center","caps":"yes"}',
			),
		).toEqual(DEFAULT_READING);
		expect(parseReading('{"font":"serif","paper":"neon"}')).toEqual({
			...DEFAULT_READING,
			font: "serif",
		});
	});

	it("keeps what was chosen and defaults the rest", () => {
		expect(parseReading('{"paper":"sepia","caps":true}')).toEqual({
			font: "default",
			width: "medium",
			paper: "sepia",
			align: "left",
			caps: true,
		});
	});
});

describe("serializeReading", () => {
	it("stores nothing for the default look", () => {
		expect(serializeReading(DEFAULT_READING)).toBeNull();
	});

	it("stores only what differs from the default", () => {
		expect(
			serializeReading({ ...DEFAULT_READING, paper: "sepia", caps: true }),
		).toBe('{"paper":"sepia","caps":true}');
	});

	it.each(CHOICES)("reads back %j", (choice) => {
		const settings = { ...DEFAULT_READING, ...choice };
		expect(parseReading(serializeReading(settings))).toEqual(settings);
	});
});

describe("text size", () => {
	it.each([
		[null, 1],
		["", 1],
		["abc", 1],
		["1.2", 1.2],
		["0.95", 0.95],
		["9", 1.4],
		["0.1", 0.85],
	])("reads %j as %d", (raw, scale) => {
		expect(parseScale(raw)).toBe(scale);
	});

	it("walks the stops one at a time and stays at the ends", () => {
		expect(SCALE_STOPS).toEqual([0.85, 0.9, 1, 1.1, 1.2, 1.3, 1.4]);
		SCALE_STOPS.slice(1).forEach((next, index) => {
			expect(stepScale(SCALE_STOPS[index], 1)).toBe(next);
			expect(stepScale(next, -1)).toBe(SCALE_STOPS[index]);
		});
		expect(stepScale(1.4, 1)).toBe(1.4);
		expect(stepScale(0.85, -1)).toBe(0.85);
	});

	it("moves a size saved between two stops to the next one", () => {
		expect(stepScale(0.95, 1)).toBe(1);
		expect(stepScale(0.95, -1)).toBe(0.9);
	});
});

describe("applyReading", () => {
	it("marks what was chosen and removes what went back to the default", () => {
		const root = fakeRoot();
		const element = root.element as unknown as HTMLElement;

		applyReading(element, {
			...DEFAULT_READING,
			font: "serif",
			paper: "cream",
			caps: true,
		});
		expect(root.attributes).toEqual({
			"data-bc-font": "serif",
			"data-bc-paper": "cream",
			"data-bc-caps": "",
		});

		applyReading(element, { ...DEFAULT_READING, align: "justify" });
		expect(root.attributes).toEqual({ "data-bc-align": "justify" });

		applyReading(element, DEFAULT_READING);
		expect(root.attributes).toEqual({});
	});
});

describe("the script that runs before the first paint", () => {
	it("uses the keys the settings are saved under", () => {
		expect(TEXT_SCALE_KEY).toBe("bc-text-scale");
		expect(READING_KEY).toBe("bc:reading");
	});

	it.each(CHOICES)("marks %j exactly as the page does later", (choice) => {
		const settings = { ...DEFAULT_READING, ...choice };
		const stored = serializeReading(settings) as string;
		expect(runInitScript({ [READING_KEY]: stored }).attributes).toEqual(
			applied(settings),
		);
	});

	it("writes nothing for a reader who never chose anything", () => {
		const root = runInitScript({});
		expect(root.attributes).toEqual({});
		expect(root.style).toEqual({});
	});

	it("ignores values it does not know", () => {
		expect(
			runInitScript({
				[READING_KEY]: '{"font":"comic","paper":"black","caps":"yes"}',
			}).attributes,
		).toEqual({});
	});

	it("sets the saved size even when the other settings are unreadable", () => {
		const root = runInitScript({
			[TEXT_SCALE_KEY]: "1.2",
			[READING_KEY]: "{not json",
		});
		expect(root.style).toEqual({ "--bc-text-scale": "1.2" });
		expect(root.attributes).toEqual({});
	});

	it("leaves a size out of range alone", () => {
		expect(runInitScript({ [TEXT_SCALE_KEY]: "9" }).style).toEqual({});
	});

	it("does not break the page when storage is refused", () => {
		expect(() => runInitScript("refused")).not.toThrow();
	});

	it("is plain enough for old browsers", () => {
		expect(READING_INIT_SCRIPT).not.toMatch(/[=]>|\blet\b|\bconst\b|`/);
	});
});

describe("the size slider", () => {
	it("has one position for each size step", () => {
		expect(SCALE_STOPS.map(stopIndex)).toEqual(SCALE_STOPS.map((_, i) => i));
	});

	it("puts a size saved between two steps beside one of them", () => {
		expect([1, 2]).toContain(stopIndex(0.95));
		expect(stopIndex(1.12)).toBe(SCALE_STOPS.indexOf(1.1));
	});
});

describe("the size of the settings window", () => {
	it("is the reader's size where the screen has room for it", () => {
		expect(windowScale(1.4, 1280, 800)).toBe(1.4);
		expect(windowScale(0.85, 1280, 800)).toBe(0.85);
		expect(windowScale(1, 320, 480)).toBe(1);
	});

	it("grows only as far as a small screen allows", () => {
		// Five colour tiles need about 360px of window.
		expect(windowScale(1.4, 320, 568)).toBe(1);
		expect(windowScale(1.4, 396, 800)).toBeCloseTo(1.1);
		// A phone held sideways has the width but not the height.
		expect(windowScale(1.4, 667, 375)).toBe(1);
	});
});
