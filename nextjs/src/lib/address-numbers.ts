/** Numbers read from an address: its path segments and its query. */

/** Highest chapter or verse number. */
export const PASSAGE_NUMBER_MAX = 200;

const PAGE_NUMBER_MAX = 1_000_000;

/** A chapter or verse: digits only, from 1 to the maximum. Null otherwise. */
export function toPassageNumber(raw: string): number | null {
	const value = Number(raw);
	return /^\d+$/.test(raw) && value >= 1 && value <= PASSAGE_NUMBER_MAX
		? value
		: null;
}

/** A page of a list: the first one when `raw` is not a positive number. */
export function toPageNumber(raw: string | null): number {
	const value = Number.parseInt(raw ?? "", 10);
	return value > 0 ? Math.min(value, PAGE_NUMBER_MAX) : 1;
}
