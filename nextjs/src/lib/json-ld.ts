/**
 * JSON for a `<script type="application/ld+json">`. A name that contains
 * "</script>" would otherwise end the tag early and let the rest run as markup,
 * so every "<" is written as the six characters \u003c: the JSON is the same, the HTML
 * can no longer be broken out of.
 */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
