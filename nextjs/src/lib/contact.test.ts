import { describe, expect, it } from "vitest";
import { USER_DATA_EXPORT_NOT_INCLUDED } from "@/domain/dto/UserDataExportDTO";
import { CONTACT_EMAIL } from "./contact";

describe("contact address", () => {
	it("is the one the owner reads", () => {
		expect(CONTACT_EMAIL).toBe("jdsc@cin.ufpe.br");
	});

	it("is the only address the data export tells people to write to", () => {
		const reasons = USER_DATA_EXPORT_NOT_INCLUDED.map((entry) => entry.reason);
		const addresses = reasons.join(" ").match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g);

		expect(addresses).toEqual([CONTACT_EMAIL, CONTACT_EMAIL]);
	});
});
