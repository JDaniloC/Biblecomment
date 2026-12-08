/** The HTTP status behind a failed call of the community service. */
export function statusOf(err: unknown): number | null {
	const failure = err as { response?: { status?: number } } | null;
	return failure?.response?.status ?? null;
}
