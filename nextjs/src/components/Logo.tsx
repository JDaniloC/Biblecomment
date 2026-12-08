import { LOGO_SRC } from "@/lib/brand";

interface LogoProps {
	width: number;
	height: number;
	/** Size / opacity utilities only — do NOT pass display classes. */
	className?: string;
	/** Empty (default) → decorative (aria-hidden). Non-empty → a11y name. */
	alt?: string;
}

/**
 * Brand mark with an automatic dark-mode variant.
 *
 * Renders BOTH SVGs and lets CSS pick one via the `.dark` class
 * (next-themes sets it before first paint). Pure CSS swap → SSR-safe:
 * no hydration mismatch, no theme flash, no JS.
 *
 * The component owns the `display` utility (`block dark:hidden` /
 * `hidden dark:block`). `className` is for size/opacity ONLY — do not
 * pass display/visibility utilities. (Note: Tailwind precedence is
 * decided by generated-CSS source order, NOT class-attribute order, so
 * reordering the strings would not "enforce" anything — the guarantee
 * is the audited call sites: all 13 pass size/opacity only.)
 */
export function Logo({ width, height, className = "", alt = "" }: LogoProps) {
	const a11y =
		alt === "" ? ({ alt: "", "aria-hidden": true } as const) : { alt };
	return (
		<>
			{/* eslint-disable-next-line @next/next/no-img-element */}
			<img
				src={LOGO_SRC}
				data-testid="brand-logo"
				width={width}
				height={height}
				className={`block dark:hidden ${className}`}
				{...a11y}
			/>
			{/* eslint-disable-next-line @next/next/no-img-element */}
			<img
				src="/assets/logo-dark.svg"
				data-testid="brand-logo"
				width={width}
				height={height}
				className={`hidden dark:block ${className}`}
				{...a11y}
			/>
		</>
	);
}

/**
 * The two gold quotation marks of the mark, taken from the same file by the id of
 * their group. The query keeps clear of the copy that browsers have held since
 * before the file had that id (/assets is cached for a year).
 */
export function LogoQuotes({ className }: { className?: string }) {
	return (
		<svg
			viewBox="518 196 139 116"
			aria-hidden="true"
			focusable="false"
			className={className}
		>
			<use href={`${LOGO_SRC}?v=quotes#quotes`} />
		</svg>
	);
}
