import { describe, expect, it } from "vitest";
import {
	TERMS_EFFECTIVE_DATE,
	TERMS_NOTICE_KEY,
	TERMS_NOTICE_PRE_PAINT,
	isTermsNoticeOver,
	termsEffectiveDateLabel,
} from "./terms";

const DAY = 24 * 60 * 60 * 1000;
// Midnight in Brasília on the day the terms took effect.
const START = Date.parse(`${TERMS_EFFECTIVE_DATE}T00:00:00-03:00`);

describe("terms effective date", () => {
	it("is written out in Portuguese for the terms page", () => {
		expect(TERMS_EFFECTIVE_DATE).toBe("2026-12-07");
		expect(termsEffectiveDateLabel()).toBe("7 de dezembro de 2026");
	});
});

const CASES: Array<[string, number, string | null, boolean]> = [
	["on the day itself", START, null, false],
	["on the 30th day", START + 30 * DAY - 1, null, false],
	["30 days later", START + 30 * DAY, null, true],
	["once closed", START + DAY, TERMS_EFFECTIVE_DATE, true],
	["when an earlier change was closed", START + DAY, "2026-04-01", false],
];

describe("isTermsNoticeOver", () => {
	it.each(CASES)("%s", (_name, now, dismissed, over) => {
		expect(isTermsNoticeOver(now, dismissed)).toBe(over);
	});
});

/** Runs the inline script the way the browser does, before React loads. */
function prePaint(now: number, getItem: (key: string) => string | null) {
	const attributes: Record<string, string> = {};
	new Function("Date", "localStorage", "document", TERMS_NOTICE_PRE_PAINT)(
		{ now: () => now },
		{ getItem },
		{
			documentElement: {
				setAttribute: (name: string, value: string) => {
					attributes[name] = value;
				},
			},
		},
	);
	return attributes["data-terms-notice"] === "closed";
}

describe("TERMS_NOTICE_PRE_PAINT", () => {
	it.each(CASES)("agrees with the rule %s", (_name, now, dismissed, over) => {
		const getItem = (key: string) =>
			key === TERMS_NOTICE_KEY ? dismissed : null;
		expect(prePaint(now, getItem)).toBe(over);
	});

	it("still ends after 30 days when storage is blocked, and never throws", () => {
		const blocked = () => {
			throw new Error("SecurityError");
		};
		expect(prePaint(START + 30 * DAY, blocked)).toBe(true);
		expect(prePaint(START + DAY, blocked)).toBe(false);
	});
});
