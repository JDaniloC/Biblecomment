import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readActive, subscribeActive, writeActive } from "./useCommunityFilter";

/** A storage that can be told to refuse, as in private browsing. */
function makeStorage() {
	const rows = new Map<string, string>();
	let refusing = false;
	const refuse = () => {
		if (refusing) throw new Error("storage refused");
	};
	return {
		refuseFromNowOn: () => {
			refusing = true;
		},
		getItem: (key: string) => {
			refuse();
			return rows.get(key) ?? null;
		},
		setItem: (key: string, value: string) => {
			refuse();
			rows.set(key, value);
		},
		removeItem: (key: string) => {
			refuse();
			rows.delete(key);
		},
	};
}

let storage: ReturnType<typeof makeStorage>;

beforeEach(() => {
	storage = makeStorage();
	vi.stubGlobal("window", new EventTarget());
	vi.stubGlobal("localStorage", storage);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("the stored choice of group", () => {
	it("is written and read for each person apart", () => {
		writeActive("ana", "alpha");

		expect(readActive("ana")).toBe("alpha");
		expect(readActive("bia")).toBeNull();
		expect(storage.getItem("bc:community-filter:ana")).toBe("alpha");
	});

	it("is removed when cleared", () => {
		writeActive("ana", "alpha");
		writeActive("ana", null);

		expect(readActive("ana")).toBeNull();
		expect(storage.getItem("bc:community-filter:ana")).toBeNull();
	});

	it("tells whoever is listening, until they stop", () => {
		const listener = vi.fn();
		const stop = subscribeActive(listener);

		writeActive("ana", "alpha");
		expect(listener).toHaveBeenCalledTimes(1);

		stop();
		writeActive("ana", null);
		expect(listener).toHaveBeenCalledTimes(1);
	});

	it("tells of a change made in another tab", () => {
		const listener = vi.fn();
		const stop = subscribeActive(listener);

		window.dispatchEvent(new Event("storage"));

		expect(listener).toHaveBeenCalledTimes(1);
		stop();
	});

	it("lasts for the page when the browser refuses to store it", () => {
		storage.refuseFromNowOn();

		writeActive("caio", "alpha");
		expect(readActive("caio")).toBe("alpha");

		writeActive("caio", null);
		expect(readActive("caio")).toBeNull();
	});

	it("is none when the browser refuses to read it", () => {
		storage.refuseFromNowOn();

		expect(readActive("davi")).toBeNull();
	});
});
