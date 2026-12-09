import { afterEach, describe, expect, it, vi } from "vitest";
import { lastCommentWhen, noteDate, noteReference } from "./group-note";

const NOW = new Date("2026-12-08T12:00:00.000Z").getTime();

afterEach(() => {
	vi.unstubAllEnvs();
});

describe("the date of a note", () => {
	it("is day and month within the year", () => {
		expect(noteDate("2026-11-29T15:00:00.000Z", NOW)).toBe("29/11");
	});

	it("adds the year for an older one", () => {
		expect(noteDate("2025-03-02T15:00:00.000Z", NOW)).toBe("02/03/2025");
	});

	it("is read in the time of São Paulo, wherever it runs", () => {
		expect(noteDate("2026-01-01T01:30:00.000Z", NOW)).toBe("31/12/2025");
	});

	it("is blank without a date", () => {
		expect(noteDate(null, NOW)).toBe("");
		expect(noteDate("ontem", NOW)).toBe("");
	});
});

describe("the passage of a note", () => {
	it("is the stored reference", () => {
		expect(noteReference({ bookReference: "Gn 1:1" })).toBe("Gn 1:1");
	});

	it("names the chapter for a comment about the whole of it", () => {
		expect(noteReference({ bookReference: "Gn 1:1", onTitle: true })).toBe(
			"Gn 1 (capítulo)",
		);
		expect(noteReference({ bookReference: "1 Co 13:1", onTitle: true })).toBe(
			"1 Co 13 (capítulo)",
		);
	});
});

describe("when a group last had a comment", () => {
	it.each([
		["2026-12-08T11:59:40.000Z", "agora"],
		["2026-12-08T09:00:00.000Z", "há 3 h"],
		["2026-12-06T12:00:00.000Z", "há 2 dias"],
		["2026-09-15T12:00:00.000Z", "em 15/09/2026"],
	])("%s reads %s", (iso, words) => {
		expect(lastCommentWhen(iso, NOW)).toBe(words);
	});

	it("is blank without a date", () => {
		expect(lastCommentWhen("ontem", NOW)).toBe("");
	});

	it("gives the day of São Paulo, as the cards do, wherever it runs", () => {
		vi.stubEnv("TZ", "UTC");
		// 22:00 of the 15th in São Paulo.
		expect(lastCommentWhen("2026-09-16T01:00:00.000Z", NOW)).toBe(
			"em 15/09/2026",
		);
	});
});
