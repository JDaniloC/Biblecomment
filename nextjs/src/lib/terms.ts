/**
 * The date of the terms of use, and how long its change is announced on the
 * home pages (section 10 of the terms). When the terms change again: move the
 * date and rewrite the sentence in TermsNotice.
 */

export const TERMS_EFFECTIVE_DATE = "2026-12-07";

/** Holds the date of the change that was closed, so a later one shows again. */
export const TERMS_NOTICE_KEY = "bc:terms-notice-dismissed";

// 30 days counted from midnight in Brasília.
const NOTICE_END =
	Date.parse(`${TERMS_EFFECTIVE_DATE}T00:00:00-03:00`) +
	30 * 24 * 60 * 60 * 1000;

/** "7 de dezembro de 2026". */
export function termsEffectiveDateLabel(): string {
	return new Date(`${TERMS_EFFECTIVE_DATE}T00:00:00Z`).toLocaleDateString(
		"pt-BR",
		{ day: "numeric", month: "long", year: "numeric", timeZone: "UTC" },
	);
}

export function isTermsNoticeOver(
	now: number,
	dismissed: string | null,
): boolean {
	return now >= NOTICE_END || dismissed === TERMS_EFFECTIVE_DATE;
}

/**
 * The same rule as an inline script: it runs before the first paint, so a
 * closed or expired notice never flashes. globals.css hides it by the
 * attribute.
 */
export const TERMS_NOTICE_PRE_PAINT = `try{if(Date.now()>=${NOTICE_END}||localStorage.getItem('${TERMS_NOTICE_KEY}')==='${TERMS_EFFECTIVE_DATE}')document.documentElement.setAttribute('data-terms-notice','closed')}catch(e){}`;
