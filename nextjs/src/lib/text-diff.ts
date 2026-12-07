/**
 * A word-by-word comparison of two versions of a comment, for the moderation
 * screen. Each side comes back as consecutive parts, flagged when the other
 * side does not have them.
 */

export interface DiffPart {
	text: string;
	changed: boolean;
}

// Words, runs of space, and every other character on its own.
const TOKEN = /[\p{L}\p{M}\p{N}]+|\s+|[^\p{L}\p{M}\p{N}\s]/gu;

/** Above this many word pairs the whole middle is marked, to stay quick. */
const MAX_PAIRS = 4_000_000;

/** Line breaks and outer space are rewritten by text boxes: not a change. */
function tokenize(text: string): string[] {
	return text.replace(/\r\n?/g, "\n").trim().match(TOKEN) ?? [];
}

/**
 * Unflags, in `changedA` and `changedB`, the longest sequence of tokens that
 * both ranges have in the same order.
 */
function unflagCommon(
	a: string[],
	b: string[],
	start: number,
	changedA: boolean[],
	changedB: boolean[],
): void {
	const countA = changedA.filter(Boolean).length;
	const countB = changedB.filter(Boolean).length;
	if (countA * countB === 0 || countA * countB > MAX_PAIRS) return;

	// length[i][j]: tokens in common from a[start + i] and b[start + j] on.
	const width = countB + 1;
	const length = new Uint32Array((countA + 1) * width);
	for (let i = countA - 1; i >= 0; i--) {
		for (let j = countB - 1; j >= 0; j--) {
			length[i * width + j] =
				a[start + i] === b[start + j]
					? length[(i + 1) * width + j + 1] + 1
					: Math.max(length[(i + 1) * width + j], length[i * width + j + 1]);
		}
	}
	let i = 0;
	let j = 0;
	while (i < countA && j < countB) {
		if (a[start + i] === b[start + j]) {
			changedA[start + i++] = false;
			changedB[start + j++] = false;
		} else if (length[(i + 1) * width + j] >= length[i * width + j + 1]) {
			i++;
		} else {
			j++;
		}
	}
}

/** Space between two changed words belongs to the change. */
function toParts(tokens: string[], changed: boolean[]): DiffPart[] {
	const parts: DiffPart[] = [];
	tokens.forEach((token, i) => {
		const flag =
			changed[i] ||
			(token.trim() === "" &&
				Boolean(changed[i - 1]) &&
				Boolean(changed[i + 1]));
		const last = parts[parts.length - 1];
		if (last && last.changed === flag) last.text += token;
		else parts.push({ text: token, changed: flag });
	});
	return parts;
}

export function diffWords(
	before: string,
	after: string,
): { before: DiffPart[]; after: DiffPart[] } {
	const oldTokens = tokenize(before);
	const newTokens = tokenize(after);
	let start = 0;
	while (
		start < oldTokens.length &&
		start < newTokens.length &&
		oldTokens[start] === newTokens[start]
	)
		start++;
	let endA = oldTokens.length;
	let endB = newTokens.length;
	while (
		endA > start &&
		endB > start &&
		oldTokens[endA - 1] === newTokens[endB - 1]
	) {
		endA--;
		endB--;
	}
	const changedA = oldTokens.map((_, i) => i >= start && i < endA);
	const changedB = newTokens.map((_, i) => i >= start && i < endB);
	unflagCommon(oldTokens, newTokens, start, changedA, changedB);
	return {
		before: toParts(oldTokens, changedA),
		after: toParts(newTokens, changedB),
	};
}
