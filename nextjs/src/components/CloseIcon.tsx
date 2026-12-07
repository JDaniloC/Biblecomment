/**
 * The "X" of an editor or a search field: black on the light theme, light on the
 * dark one. As an image it could not follow the theme and stayed black on dark.
 * The button around it carries the accessible name.
 */
export function CloseIcon({ size = 20 }: { size?: number }) {
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className="text-black dark:text-slate-100"
		>
			<line x1="18" y1="6" x2="6" y2="18" />
			<line x1="6" y1="6" x2="18" y2="18" />
		</svg>
	);
}
