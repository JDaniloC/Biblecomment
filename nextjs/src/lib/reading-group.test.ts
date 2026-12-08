import { describe, it, expect } from "vitest";
import { judgeGroup, splitByGroup } from "./reading-group";

describe("splitByGroup", () => {
	it("puts the group's comments apart, keeping the order of each side", () => {
		const list = [
			{ id: "a" },
			{ id: "b", fromGroup: true },
			{ id: "c", fromGroup: false },
			{ id: "d", fromGroup: true },
		];

		const { group, others } = splitByGroup(list);

		expect(group.map((row) => row.id)).toEqual(["b", "d"]);
		expect(others.map((row) => row.id)).toEqual(["a", "c"]);
	});

	it("takes an empty list", () => {
		expect(splitByGroup([])).toEqual({ group: [], others: [] });
	});
});

describe("judgeGroup", () => {
	const followed = {
		slug: "alpha",
		name: "Alpha",
		following: true,
		viewerIsMember: false,
	};
	it("keeps a group that exists and is on the reader's list", () => {
		expect(judgeGroup("alpha", "alpha", followed)).toBe("keep");
	});

	it("lets go of a group that does not exist", () => {
		expect(judgeGroup("alpha", "alpha", null)).toBe("clear");
	});

	it("lets go of a group that is not on the reader's list", () => {
		const group = { ...followed, following: false };
		expect(judgeGroup("alpha", "alpha", group)).toBe("clear");
	});

	it("keeps it when the answer was for a visitor, who has no list", () => {
		const group = { ...followed, following: null };
		expect(judgeGroup("alpha", "alpha", group)).toBe("keep");
	});

	it("ignores an answer about a choice that has changed since", () => {
		expect(judgeGroup("alpha", "beta", followed)).toBe("ignore");
		expect(judgeGroup("alpha", null, null)).toBe("ignore");
	});

	it("ignores an answer when no group was asked about", () => {
		expect(judgeGroup(null, null, null)).toBe("ignore");
	});

	it("ignores an answer that says nothing about the group", () => {
		// skipcq: JS-W1042
		expect(judgeGroup("alpha", "alpha", undefined)).toBe("ignore");
	});
});
