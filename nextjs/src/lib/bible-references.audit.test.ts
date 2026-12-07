/**
 * Coverage review over a dump of real comments. Skipped unless REFS_AUDIT_FILE
 * points to a JSON array of { bookReference, text } kept OUTSIDE the repository:
 * it is user content, so neither the dump nor this output is ever committed.
 *
 *   REFS_AUDIT_FILE=/path/comments.json ./node_modules/.bin/vitest run bible-references.audit
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	findBibleReferences,
	referenceContext,
	referenceLabel,
} from "./bible-references";

const file = process.env.REFS_AUDIT_FILE;

interface DumpedComment {
	bookReference: string;
	text: string;
}

const around = (text: string, start: number, end: number) =>
	text.slice(Math.max(0, start - 30), end + 30).replace(/\s+/g, " ");

describe.skipIf(!file)("bible references audit", () => {
	it("prints every link and every number left unlinked", () => {
		const comments = JSON.parse(
			readFileSync(file ?? "", "utf8"),
		) as DumpedComment[];
		const matches: string[] = [];
		const leftovers: string[] = [];
		let linkedComments = 0;

		for (const { bookReference, text } of comments) {
			const refs = findBibleReferences(text, referenceContext(bookReference));
			if (refs.length > 0) linkedComments++;
			for (const ref of refs) {
				const written = text.slice(ref.start, ref.end);
				matches.push(`${bookReference} | ${written} => ${referenceLabel(ref)}`);
			}
			for (const { 0: digits, index } of text.matchAll(
				/\d+(?:[:.\-–]\d+)*/gu,
			)) {
				const linked = refs.some(
					(ref) => index < ref.end && index + digits.length > ref.start,
				);
				if (!linked)
					leftovers.push(
						`${bookReference} | ${around(text, index, index + digits.length)}`,
					);
			}
		}

		// Not console.log: some reporters hide the logs of passing tests.
		process.stdout.write(
			[
				`== ${matches.length} links in ${linkedComments} of ${comments.length} comments`,
				...matches,
				`== ${leftovers.length} numbers left unlinked`,
				...leftovers,
				"",
			].join("\n"),
		);
		expect(comments.length).toBeGreaterThan(0);
	});
});
