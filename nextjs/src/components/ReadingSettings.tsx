"use client";

import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type KeyboardEvent,
	type ReactNode,
} from "react";
import { useTheme } from "next-themes";
import Modal from "@/components/Modal";
import { Button } from "@/components/Button";
import {
	DEFAULT_READING,
	READING_KEY,
	SCALE_STOPS,
	TEXT_SCALE_KEY,
	applyReading,
	parseReading,
	parseScale,
	serializeReading,
	stepScale,
	stopIndex,
	windowScale,
	type ReadingSettings,
} from "@/lib/reading-settings";

// What the browser refused to store, kept so the choice holds until the page is
// reloaded. Everything else is read from storage, which another tab may change.
const refused = new Map<string, string | null>();

function read(key: string): string | null {
	const kept = refused.get(key);
	if (kept !== undefined) return kept;
	try {
		return window.localStorage.getItem(key);
	} catch {
		return null;
	}
}

function write(key: string, value: string | null) {
	try {
		if (value === null) window.localStorage.removeItem(key);
		else window.localStorage.setItem(key, value);
		refused.delete(key);
	} catch {
		refused.set(key, value);
	}
}

function applyScale(scale: number | null) {
	const { style } = document.documentElement;
	if (scale === null) style.removeProperty("--bc-text-scale");
	else style.setProperty("--bc-text-scale", String(scale));
}

type Option<T extends string> = [
	value: T,
	label: ReactNode,
	example: ReactNode,
];

/** Lines of text for a drawing: each runs from x1 to x2 at its own height. */
function Lines({ rows }: { rows: [x1: number, x2: number, y: number][] }) {
	return (
		<g stroke="currentColor" strokeWidth="2" strokeLinecap="round">
			{rows.map(([x1, x2, y]) => (
				<line key={y} x1={x1} x2={x2} y1={y} y2={y} />
			))}
		</g>
	);
}

/** A little page with its column of text. */
function pageDrawing(column: number) {
	const x1 = 28 - column / 2;
	return (
		<svg width="56" height="24" viewBox="0 0 56 24" fill="none">
			<rect
				x="1"
				y="1"
				width="54"
				height="22"
				rx="3"
				stroke="currentColor"
				strokeOpacity="0.45"
				strokeWidth="1.5"
			/>
			<Lines rows={[7, 12, 17].map((y) => [x1, x1 + column, y])} />
		</svg>
	);
}

/** Four lines starting together and ending where `ends` says. */
function alignmentDrawing(ends: number[]) {
	return (
		<svg width="36" height="24" viewBox="0 0 36 24" fill="none">
			<Lines rows={ends.map((x2, line) => [2, x2, 3 + line * 6])} />
		</svg>
	);
}

// Large enough for the two serif fonts to be told apart.
const sample = (text: string, family: string) => (
	<span className={`text-2xl leading-none ${family}`}>{text}</span>
);

/** The page colour with letters on it, kept as it is in high contrast. */
const swatch = (colours: string) => (
	<span
		className={`flex h-6 w-full max-w-11 items-center justify-center rounded-md border border-slate-300 dark:border-slate-600 font-serif text-sm leading-none forced-colors:forced-color-adjust-none ${colours}`}
	>
		Aa
	</span>
);

const FONTS: Option<ReadingSettings["font"]>[] = [
	["default", "Padrão", sample("Aa", "font-serif")],
	["serif", "Com serifa", sample("Aa", "font-lora")],
	["sans", "Sem serifa", sample("Aa", "font-sans")],
];

const WIDTHS: Option<ReadingSettings["width"]>[] = [
	["narrow", "Estreita", pageDrawing(18)],
	["medium", "Média", pageDrawing(32)],
	["wide", "Larga", pageDrawing(46)],
];

const PAPERS: Option<ReadingSettings["paper"] | "dark">[] = [
	["default", "Padrão", swatch("bg-[#f9f9f7] text-[#1a1a1a]")],
	["cream", "Creme", swatch("bg-paper-cream text-[#1a1a1a]")],
	["sepia", "Sépia", swatch("bg-paper-sepia text-[#1a1a1a]")],
	[
		"blue",
		// "Azul suave" does not fit a fifth of a phone: the second word is read
		// out there, not shown.
		<>
			Azul<span className="max-sm:sr-only"> suave</span>
		</>,
		swatch("bg-paper-blue text-[#1a1a1a]"),
	],
	["dark", "Escuro", swatch("bg-slate-950 text-slate-100")],
];

const ALIGNMENTS: Option<ReadingSettings["align"]>[] = [
	["left", "À esquerda", alignmentDrawing([34, 24, 30, 18])],
	["justify", "Justificado", alignmentDrawing([34, 34, 34, 34])],
];

const CASES: Option<"normal" | "caps">[] = [
	["normal", "Normais", sample("Aa", "font-serif")],
	["caps", "Maiúsculas", sample("AA", "font-serif")],
];

const LEGEND = "mb-1.5 text-sm font-semibold";

// The selected one is told apart by the thicker border, not by colour alone.
// High contrast drops that border (a shadow) and the tint, so there it is filled
// with the system's highlight colour, and the focus ring, which the system then
// leaves alone, takes its text colour.
const TILE =
	"flex h-full flex-col items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-0.5 py-1.5 text-center text-xs max-[399px]:text-[11px] leading-4 text-slate-700 dark:text-slate-200 peer-checked:border-brand peer-checked:ring-1 peer-checked:ring-brand peer-checked:bg-brand/10 peer-checked:text-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand forced-colors:peer-checked:forced-color-adjust-none forced-colors:peer-checked:bg-[Highlight] forced-colors:peer-checked:text-[HighlightText] forced-colors:peer-checked:border-[Highlight] forced-colors:peer-checked:ring-[Highlight] forced-colors:peer-focus-visible:outline-[CanvasText]";

const STEPPER =
	"shrink-0 font-semibold leading-none aria-disabled:opacity-40 aria-disabled:cursor-default aria-disabled:hover:bg-transparent dark:aria-disabled:hover:bg-transparent";

/** One group: a row of equal tiles, each a drawing with its name under it. */
function Choices<T extends string>({
	legend,
	name,
	options,
	value,
	onChange,
	hint,
	className = "",
}: {
	legend: string;
	name: string;
	options: Option<T>[];
	value: T;
	onChange: (value: T) => void;
	hint?: string;
	className?: string;
}) {
	return (
		<fieldset className={`min-w-0 ${className}`}>
			<legend className={LEGEND}>{legend}</legend>
			<div className="grid grid-flow-col auto-cols-fr gap-1.5 max-[359px]:gap-1">
				{options.map(([option, label, example]) => (
					<label key={option} className="relative min-w-0">
						{/* Invisible, over the whole tile: the keyboard scrolls all of
						    it into view and a screen reader finds it under the finger. */}
						<input
							type="radio"
							className="peer absolute inset-0 m-0 h-full w-full scroll-my-2 appearance-none opacity-0"
							name={name}
							value={option}
							checked={value === option}
							onChange={() => onChange(option)}
						/>
						<span className={TILE}>
							<span
								aria-hidden="true"
								className="flex h-6 w-full items-center justify-center"
							>
								{example}
							</span>
							<span>{label}</span>
						</span>
					</label>
				))}
			</div>
			{hint && <p className="mt-1.5 text-balance text-xs text-muted">{hint}</p>}
		</fieldset>
	);
}

/**
 * The text size as a slider that only lands on the size steps, between a small
 * "A" and a big one that move it one step.
 */
function SizeSlider({
	scale,
	onChange,
}: {
	scale: number;
	onChange: (scale: number) => void;
}) {
	const index = stopIndex(scale);
	const percent = `${Math.round(scale * 100)}%`;
	// A finger that only means to scroll the window may land on the slider, which
	// jumps to it before the browser knows: once the gesture turns into a scroll
	// (pointercancel), the size goes back.
	const touched = useRef(scale);
	// The thumb is 22px: its centre travels 11px short of each end.
	const filled = `calc(11px + (100% - 22px) * ${index / (SCALE_STOPS.length - 1)})`;

	// From a size saved between two steps, an arrow goes to the next one.
	function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (SCALE_STOPS.includes(scale)) return;
		const up = event.key === "ArrowRight" || event.key === "ArrowUp";
		const down = event.key === "ArrowLeft" || event.key === "ArrowDown";
		if (!up && !down) return;
		event.preventDefault();
		onChange(stepScale(scale, up ? 1 : -1));
	}

	return (
		<div>
			<div className="mb-1 flex items-baseline justify-between gap-2 text-sm font-semibold">
				<label htmlFor="bc-size">Tamanho do texto</label>
				<output htmlFor="bc-size" className="tabular-nums text-accent">
					{percent}
				</output>
			</div>
			<div className="flex items-center gap-2">
				{/* aria-disabled, not disabled: that would drop the focus. */}
				{/* The negative margins line the letters up with the tiles' edges. */}
				<Button
					type="button"
					variant="ghost"
					size="icon"
					className={`${STEPPER} -ml-3.5 text-xs`}
					aria-label="Diminuir tamanho do texto"
					aria-disabled={scale <= SCALE_STOPS[0]}
					onClick={() => onChange(stepScale(scale, -1))}
				>
					A
				</Button>
				<div className="relative flex min-w-0 flex-1 items-center">
					{/* The track, drawn behind the control: its line, the part up to
					    the thumb and one dot for each step. */}
					<span aria-hidden="true" className="forced-colors:hidden">
						<span className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-slate-200 dark:bg-slate-700" />
						<span
							className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-brand"
							style={{ width: filled }}
						/>
						<span className="absolute inset-x-[9px] top-1/2 flex -translate-y-1/2 justify-between">
							{SCALE_STOPS.map((stop, step) => (
								<span
									key={stop}
									className={`h-1 w-1 rounded-full ${step < index ? "bg-white/80" : "bg-slate-400 dark:bg-slate-500"}`}
								/>
							))}
						</span>
					</span>
					<input
						id="bc-size"
						type="range"
						className="bc-range relative w-full"
						min={0}
						max={SCALE_STOPS.length - 1}
						step={1}
						value={index}
						aria-valuetext={percent}
						onChange={(e) => onChange(SCALE_STOPS[Number(e.target.value)])}
						onKeyDown={onKeyDown}
						onPointerDown={() => {
							touched.current = scale;
						}}
						onPointerCancel={() => onChange(touched.current)}
					/>
				</div>
				<Button
					type="button"
					variant="ghost"
					size="icon"
					className={`${STEPPER} -mr-2.5 text-[22px]`}
					aria-label="Aumentar tamanho do texto"
					aria-disabled={scale >= SCALE_STOPS[SCALE_STOPS.length - 1]}
					onClick={() => onChange(stepScale(scale, 1))}
				>
					A
				</Button>
			</div>
		</div>
	);
}

/** The "Aa" of the chapter header and the window it opens. */
export function ReadingSettingsButton() {
	const [open, setOpen] = useState(false);
	const [scale, setScale] = useState(1);
	const [reading, setReading] = useState(DEFAULT_READING);
	// The size the window is drawn at, fixed while it is open: the slider must
	// not move under the finger as it changes the page's size.
	const [drawnAt, setDrawnAt] = useState(1);
	const { resolvedTheme, setTheme } = useTheme();
	// Modal's effect depends on onClose: a new function on every change would
	// send the focus back to its close button.
	const close = useCallback(() => setOpen(false), []);

	useEffect(() => {
		const savedScale = read(TEXT_SCALE_KEY);
		const saved = parseReading(read(READING_KEY));
		setScale(parseScale(savedScale));
		setReading(saved);
		applyScale(savedScale === null ? null : parseScale(savedScale));
		applyReading(document.documentElement, saved);
	}, []);

	function changeScale(next: number) {
		if (next === scale) return;
		setScale(next);
		applyScale(next);
		write(TEXT_SCALE_KEY, String(next));
	}

	function change(patch: Partial<ReadingSettings>) {
		const next = { ...reading, ...patch };
		setReading(next);
		applyReading(document.documentElement, next);
		write(READING_KEY, serializeReading(next));
	}

	// "Escuro" is the site's dark theme: the saved light colour stays for later.
	// A reader who follows the system, in light mode, keeps following it.
	function choosePaper(paper: ReadingSettings["paper"] | "dark") {
		if (paper === "dark") {
			setTheme("dark");
			return;
		}
		change({ paper });
		if (resolvedTheme === "dark") setTheme("light");
	}

	// The chapter tour points at the button. A window opened then would sit under
	// the tour's shade, out of reach (driver.js marks <body> while it runs).
	function openWindow() {
		if (document.body.classList.contains("driver-active")) return;
		// Read from the page: the button can be pressed before the saved size
		// has reached the state.
		const { style } = document.documentElement;
		const current = parseScale(style.getPropertyValue("--bc-text-scale"));
		setDrawnAt(windowScale(current, window.innerWidth, window.innerHeight));
		setOpen(true);
	}

	function restore() {
		setScale(1);
		setReading(DEFAULT_READING);
		applyScale(null);
		applyReading(document.documentElement, DEFAULT_READING);
		write(TEXT_SCALE_KEY, null);
		write(READING_KEY, null);
	}

	return (
		<>
			<Button
				type="button"
				variant="ghost"
				size="icon"
				className="transition-colors"
				onClick={openWindow}
				aria-label="Ajustes de leitura"
				title="Ajustes de leitura"
				aria-haspopup="dialog"
				data-testid="reading-settings-button"
			>
				<span aria-hidden="true" className="text-[15px] font-semibold">
					Aa
				</span>
			</Button>

			<Modal
				show={open}
				onClose={close}
				title="Ajustes de leitura"
				size="md"
				scale={drawnAt}
				tall
				noPadding
			>
				<div className="flex flex-col gap-3 px-5 py-3.5">
					<SizeSlider scale={scale} onChange={changeScale} />
					<Choices
						legend="Fonte"
						name="bc-font"
						options={FONTS}
						value={reading.font}
						onChange={(font) => change({ font })}
					/>
					<Choices
						legend="Largura do texto"
						name="bc-width"
						options={WIDTHS}
						value={reading.width}
						onChange={(width) => change({ width })}
						className="hidden md:block"
					/>
					<Choices
						legend="Cor da página"
						name="bc-paper"
						options={PAPERS}
						value={resolvedTheme === "dark" ? "dark" : reading.paper}
						onChange={choosePaper}
						hint="Escuro usa o tema escuro; as outras, o claro."
					/>
					<Choices
						legend="Alinhamento"
						name="bc-align"
						options={ALIGNMENTS}
						value={reading.align}
						onChange={(align) => change({ align })}
					/>
					<Choices
						legend="Letras"
						name="bc-caps"
						options={CASES}
						value={reading.caps ? "caps" : "normal"}
						onChange={(letters) => change({ caps: letters === "caps" })}
					/>

					<div className="flex justify-end">
						<Button
							type="button"
							variant="link"
							className="text-sm font-medium"
							onClick={restore}
						>
							Restaurar padrão
						</Button>
					</div>
				</div>
			</Modal>
		</>
	);
}
