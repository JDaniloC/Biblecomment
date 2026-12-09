import { describe, expect, it, vi } from "vitest";
import { firstPressOnly } from "./first-press";

describe("firstPressOnly", () => {
	it.each([
		["the keyboard", 0],
		["a single press", 1],
	])("runs for %s", (_how, detail) => {
		const action = vi.fn();

		firstPressOnly(action)({ detail });

		expect(action).toHaveBeenCalledTimes(1);
	});

	it.each([2, 3])("ignores press %i of a quick series", (detail) => {
		const action = vi.fn();

		firstPressOnly(action)({ detail });

		expect(action).not.toHaveBeenCalled();
	});

	it("hands the event to the action", () => {
		const action = vi.fn();
		const event = { detail: 1 };

		firstPressOnly(action)(event);

		expect(action).toHaveBeenCalledWith(event);
	});
});
