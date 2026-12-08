/**
 * A request to the app made from Node by one account, with its own sign-in and
 * its own cookies (cy.requestAs).
 *
 * cy.request shares the browser's cookies, and Auth.js stores the session
 * cookie again each time it answers GET /api/auth/session, which an open page
 * asks for as it loads. So changing account in the browser while a page is open
 * is a race: a late answer puts the page's account back, and the next
 * cy.request goes out as that account.
 */

export interface RequestAsInput {
	baseUrl: string;
	email: string;
	password: string;
	method: string;
	url: string;
	body?: unknown;
}

export interface RequestAsResult {
	status: number;
	/** The parsed JSON, or null when the answer is not JSON. */
	body: unknown;
}

export async function requestAs({
	baseUrl,
	email,
	password,
	method,
	url,
	body,
}: RequestAsInput): Promise<RequestAsResult> {
	const jar = new Map<string, string>();

	async function send(path: string, init: RequestInit = {}) {
		const headers = new Headers(init.headers);
		headers.set(
			"cookie",
			[...jar].map(([name, value]) => `${name}=${value}`).join("; "),
		);
		const res = await fetch(new URL(path, baseUrl), {
			...init,
			headers,
			redirect: "manual",
		});
		for (const cookie of res.headers.getSetCookie()) {
			const [pair] = cookie.split(";");
			const at = pair.indexOf("=");
			jar.set(pair.slice(0, at), pair.slice(at + 1));
		}
		return res;
	}

	const csrf = await send("/api/auth/csrf");
	const { csrfToken } = (await csrf.json()) as { csrfToken: string };
	await send("/api/auth/callback/credentials", {
		method: "POST",
		body: new URLSearchParams({ email, password, csrfToken }),
	});
	if (![...jar.keys()].some((name) => name.includes("session-token"))) {
		throw new Error(`requestAs(${email}): the sign-in was refused`);
	}

	const res = await send(url, {
		method,
		...(body !== undefined && {
			headers: { "content-type": "application/json" },
			body: JSON.stringify(body),
		}),
	});
	return { status: res.status, body: await res.json().catch(() => null) };
}
