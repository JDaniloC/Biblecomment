import { afterEach, describe, expect, it, vi } from "vitest";
import { isOfflineBibleEnabled } from "./OfflineSyncProvider";

afterEach(() => vi.unstubAllGlobals());

const stored = (value: string | null) =>
	vi.stubGlobal("window", { localStorage: { getItem: () => value } });

describe("isOfflineBibleEnabled", () => {
	it("is on until this device turns it off", () => {
		stored(null);
		expect(isOfflineBibleEnabled()).toBe(true);
		stored("0");
		expect(isOfflineBibleEnabled()).toBe(false);
	});

	it("is off, without throwing, when the browser blocks storage", () => {
		// Reading the property itself throws, as with site data blocked.
		vi.stubGlobal("window", {
			get localStorage(): Storage {
				throw new DOMException("blocked", "SecurityError");
			},
		});

		expect(isOfflineBibleEnabled()).toBe(false);
	});
});
