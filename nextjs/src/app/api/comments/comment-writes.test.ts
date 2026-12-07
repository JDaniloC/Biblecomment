import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const APP_DIR = fileURLToPath(new URL("../..", import.meta.url));

// Reads that route handlers and server actions may run on the model directly.
// Any write has to go through a use case, which is where the verified-e-mail,
// active-account and ownership checks live.
const READS = new Set([
	"aggregate",
	"countDocuments",
	"distinct",
	"exists",
	"find",
	"findById",
	"findOne",
]);

describe("comment writes under src/app", () => {
	it("never touches the comment collection around the use cases", () => {
		const sources = readdirSync(APP_DIR, { recursive: true, encoding: "utf8" })
			.map((file) => file.replaceAll("\\", "/"))
			.filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file));
		// Guards the scan itself: a wrong APP_DIR would pass with nothing read.
		expect(sources).toContain("api/comments/[id]/route.ts");

		const writes = sources.flatMap((file) =>
			[
				...readFileSync(join(APP_DIR, file), "utf8").matchAll(
					/\bnew\s+CommentModel\b|\bCommentModel\s*\.\s*(\w+)/g,
				),
			]
				.filter(([, method]) => !READS.has(method ?? ""))
				.map(([match]) => `${file}: ${match}`),
		);

		expect(writes).toEqual([]);
	});
});
