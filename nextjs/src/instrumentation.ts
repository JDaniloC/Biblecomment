import * as Sentry from "@sentry/nextjs";
import { reportOptions } from "@/lib/sentry-scrub";

export function register() {
	if (!process.env.SENTRY_DSN) return;

	if (process.env.NEXT_RUNTIME === "nodejs") {
		Sentry.init({
			dsn: process.env.SENTRY_DSN,
			environment: process.env.NODE_ENV,
			tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 0,
			// Replaces the HTTP integration Next's SDK adds: the same setting, and
			// request bodies are not read.
			integrations: [
				Sentry.httpIntegration({
					disableIncomingRequestSpans: true,
					maxIncomingRequestBodySize: "none",
				}),
			],
			// What reports collect and what they leave out.
			...reportOptions,
		});
	}

	if (process.env.NEXT_RUNTIME === "edge") {
		Sentry.init({
			dsn: process.env.SENTRY_DSN,
			environment: process.env.NODE_ENV,
			tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 0,
			// What reports collect and what they leave out.
			...reportOptions,
		});
	}
}

export const onRequestError = Sentry.captureRequestError;
