import { forwardRef, type ButtonHTMLAttributes } from "react";

/**
 * The one place that decides how buttons are coloured.
 *
 * - `variant` is the colour: text, fill, border colour and hover. Change a line
 *   here and every button of that kind changes. Callers add no colour classes.
 * - `size` is a shape that repeats across screens. A button with its own shape
 *   skips it and passes the classes through `className`.
 *
 * Links that look like buttons use `buttonClass` directly.
 * Button.test.tsx checks every variant for 4.5:1 contrast in light and dark.
 */

const SECONDARY_HOVER = "hover:bg-slate-50 dark:hover:bg-slate-800";
const NEUTRAL_BORDER = "border-slate-200 dark:border-slate-700";

export const BUTTON_VARIANTS = {
	// Filled. `not-disabled:` because a disabled one must not react to the mouse
	// (`enabled:` would miss the links that borrow these classes).
	primary:
		"bg-brand text-white border-brand not-disabled:hover:bg-brand-strong",
	danger: "bg-red-600 text-white not-disabled:hover:bg-red-700",
	success: "bg-green-700 text-white not-disabled:hover:bg-green-800",
	warning: "bg-amber-700 text-white not-disabled:hover:bg-amber-800",
	highlight: "bg-orange-700 text-white not-disabled:hover:bg-orange-800",

	// Blue
	outline: "border-brand text-accent hover:bg-brand/10",
	"outline-faint": "border-brand/40 text-accent hover:bg-brand-soft",
	soft: "border-brand/30 bg-brand/10 text-accent hover:bg-brand/15",
	link: "text-accent hover:underline",
	accent: "text-accent",

	// Neutral, bordered
	secondary: `${NEUTRAL_BORDER} text-slate-700 dark:text-slate-200 ${SECONDARY_HOVER}`,
	subtle: `${NEUTRAL_BORDER} text-slate-600 dark:text-slate-300 ${SECONDARY_HOVER}`,
	"subtle-danger": `${NEUTRAL_BORDER} text-slate-600 dark:text-slate-300 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-700 dark:hover:text-red-300 hover:border-red-200 dark:hover:border-red-900/60`,
	"secondary-accent": `${NEUTRAL_BORDER} text-slate-700 dark:text-slate-200 hover:border-brand hover:text-accent`,
	"secondary-field": `border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 ${SECONDARY_HOVER}`,
	toggle:
		"bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600 hover:border-brand hover:text-accent",
	surface:
		"bg-white dark:bg-slate-900 border-gray-200 dark:border-slate-700 text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800",

	// Coloured, bordered
	"danger-outline":
		"border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/30",
	"danger-bordered":
		"border-red-600 dark:border-red-400 text-red-600 dark:text-red-400",
	"success-outline":
		"border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-900/20",
	"warning-outline":
		"border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-900/20",

	// Text only
	muted: "text-muted hover:text-slate-700 dark:hover:text-slate-200",
	"muted-accent": "text-muted hover:text-accent",
	"muted-danger":
		"text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300",

	// Icon
	ghost:
		"text-muted hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
	"ghost-muted": "text-muted hover:bg-slate-100 dark:hover:bg-slate-800",
	"chip-accent":
		"bg-slate-100 dark:bg-slate-800 text-muted hover:bg-brand/10 hover:text-accent",
	"chip-danger":
		"bg-slate-100 dark:bg-slate-800 text-muted hover:bg-red-500/10 hover:text-red-700 dark:hover:text-red-400",
} as const;

export const BUTTON_SIZES = {
	md: "text-sm font-semibold px-4 py-2 rounded-md",
	sm: "text-xs font-semibold px-3 py-1.5 rounded-md",
	compact: "text-[12px] px-3 py-1.5 rounded-md",
	block: "w-full py-2.5 rounded-lg font-semibold",
	form: "h-[35.5px] px-5 rounded-[7px] text-[13px] font-semibold whitespace-nowrap",
	icon: "inline-flex items-center justify-center w-9 h-9 rounded-md",
} as const;

export type ButtonVariant = keyof typeof BUTTON_VARIANTS;
export type ButtonSize = keyof typeof BUTTON_SIZES;

interface Style {
	variant: ButtonVariant;
	size?: ButtonSize;
	className?: string;
}

export function buttonClass({ variant, size, className }: Style): string {
	return [BUTTON_VARIANTS[variant], size && BUTTON_SIZES[size], className]
		.filter(Boolean)
		.join(" ");
}

export const Button = forwardRef<
	HTMLButtonElement,
	ButtonHTMLAttributes<HTMLButtonElement> & Style
>(function Button({ variant, size, className, ...props }, ref) {
	// No default `type`: inside a form a plain <button> submits, and so must this.
	return (
		<button
			ref={ref}
			className={buttonClass({ variant, size, className })}
			{...props}
		/>
	);
});
