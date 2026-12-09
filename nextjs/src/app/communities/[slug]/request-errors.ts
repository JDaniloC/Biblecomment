/** The HTTP status behind a failed call of the community service. */
export function statusOf(err: unknown): number | null {
	const failure = err as { response?: { status?: number } } | null;
	return failure?.response?.status ?? null;
}

/**
 * Refused as no longer allowed, or as no longer there: what the page shows is
 * behind. A request that never got an answer says nothing about that.
 */
export function isBehind(err: unknown): boolean {
	const status = statusOf(err);
	return status === 403 || status === 404;
}
