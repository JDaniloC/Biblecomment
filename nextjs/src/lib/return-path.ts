/** Where signing in leads when no page of this site is asked for. */
const DEFAULT_PATH = "/home";

/**
 * The path to open after signing in, from the `callbackUrl` of the login
 * address. `value` may be a path or a full address, `origin` is this site's
 * (`window.location.origin`). The answer is always a path of this site, with
 * its query and hash.
 */
export function returnPath(
	value: string | null | undefined,
	origin: string,
): string {
	if (!value) return DEFAULT_PATH;
	let url: URL;
	try {
		url = new URL(value, origin);
	} catch {
		return DEFAULT_PATH;
	}
	// Judged after parsing, which is how the browser reads it. A path starts
	// with exactly one slash: after two comes a host, and some schemes report
	// this origin without having a path at all.
	const { pathname, search, hash } = url;
	if (
		url.origin !== origin ||
		!pathname.startsWith("/") ||
		pathname.startsWith("//")
	) {
		return DEFAULT_PATH;
	}
	return pathname + search + hash;
}
