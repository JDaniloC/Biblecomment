"use client";

import { useCallback, useEffect, useState } from "react";
import { BRAND_NAME } from "@/lib/brand";
import {
	markSplashPlayed,
	readSplashPlayed,
	shouldShowAppSplash,
	SPLASH_TIMINGS,
} from "@/lib/app-splash";

type SplashPhase = "idle" | "playing" | "exiting" | "done";

const BRAND_LETTERS = Array.from(BRAND_NAME);

/**
 * Kinetic entrance splash for the installed TWA/PWA (and `?splash=1` preview):
 * writes "BibleComment" with a golden ink underline, reconstructs the logo
 * strokes (cover -> open page -> comment bubble -> gold quotes + sheen), and
 * fades smoothly into the loaded page.
 */
export function AppSplash() {
	const [phase, setPhase] = useState<SplashPhase>("idle");

	const dismiss = useCallback(() => {
		setPhase((current) => {
			if (current !== "playing") return current;
			return "exiting";
		});
	}, []);

	useEffect(() => {
		const shouldPlay = shouldShowAppSplash({
			standalone: Boolean(
				window.matchMedia?.("(display-mode: standalone)").matches,
			),
			referrer: document.referrer || "",
			search: window.location.search,
			pathname: window.location.pathname,
			alreadyPlayed: readSplashPlayed(),
			reducedMotion: Boolean(
				window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
			),
		});

		if (!shouldPlay) {
			document.documentElement.removeAttribute("data-bc-splash");
			setPhase("done");
			return;
		}

		markSplashPlayed();
		setPhase("playing");

		const frameId = window.requestAnimationFrame(() => {
			document.documentElement.removeAttribute("data-bc-splash");
		});

		const exitTimer = window.setTimeout(() => {
			setPhase("exiting");
		}, SPLASH_TIMINGS.exitStartMs);

		const doneTimer = window.setTimeout(() => {
			setPhase("done");
		}, SPLASH_TIMINGS.unmountMs);

		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				dismiss();
			}
		};
		window.addEventListener("keydown", onKeyDown);

		return () => {
			window.cancelAnimationFrame(frameId);
			window.clearTimeout(exitTimer);
			window.clearTimeout(doneTimer);
			window.removeEventListener("keydown", onKeyDown);
			document.documentElement.removeAttribute("data-bc-splash");
		};
	}, [dismiss]);

	useEffect(() => {
		if (phase !== "exiting") return;
		const hideTimer = window.setTimeout(() => {
			setPhase("done");
		}, 380);
		return () => {
			window.clearTimeout(hideTimer);
		};
	}, [phase]);

	if (phase !== "playing" && phase !== "exiting") return null;

	return (
		<div
			data-testid="app-splash"
			role="presentation"
			aria-hidden="true"
			onClick={dismiss}
			className={`fixed inset-0 z-[300] flex flex-col items-center justify-center overflow-hidden select-none px-6 bc-splash${
				phase === "exiting" ? " bc-splash-exiting" : ""
			}`}
		>
			<div className="bc-splash-aura" />

			<div className="relative flex flex-col items-center">
				{/* Reconstructed geometric logo */}
				<div className="relative mb-5 overflow-hidden rounded-2xl p-2">
					<svg
						viewBox="0 0 240 170"
						width={152}
						height={108}
						className="bc-splash-unfold overflow-visible"
					>
						{/* Outer left book cover */}
						<path
							pathLength={1}
							d="M 42 32 L 22 32 L 22 138 L 62 138 C 86 138 104 144 120 156"
							fill="none"
							strokeWidth="10.5"
							strokeLinecap="round"
							strokeLinejoin="round"
							className="bc-splash-stroke bc-splash-path-cover"
						/>
						{/* Inner open left page */}
						<path
							pathLength={1}
							d="M 116 149 C 98 130 74 122 44 122 L 44 19 C 74 19 98 27 115 44"
							fill="none"
							strokeWidth="10.5"
							strokeLinecap="round"
							strokeLinejoin="round"
							className="bc-splash-stroke bc-splash-path-page"
						/>
						{/* Right speech-bubble page */}
						<path
							pathLength={1}
							d="M 120 155 L 120 76 C 120 34 142 16 172 16 C 202 16 218 42 218 76 C 218 98 210 114 198 123 L 212 146 L 178 134 C 156 134 136 142 120 155"
							fill="none"
							strokeWidth="10.5"
							strokeLinecap="round"
							strokeLinejoin="round"
							className="bc-splash-stroke bc-splash-path-bubble"
						/>
						{/* Expanding gold halo ring behind the quotes */}
						<circle
							cx={168}
							cy={76}
							r={30}
							fill="none"
							strokeWidth="2.5"
							className="bc-splash-ring"
						/>
						{/* Left gold quotation mark */}
						<path
							d="M 148 59 H 165 V 77 C 165 87 159 93 148 95 V 87 C 154 85 157 82 157 76 H 148 Z"
							className="bc-splash-quote bc-splash-quote-1"
						/>
						{/* Right gold quotation mark */}
						<path
							d="M 172 59 H 189 V 77 C 189 87 183 93 172 95 V 87 C 178 85 181 82 181 76 H 172 Z"
							className="bc-splash-quote bc-splash-quote-2"
						/>
					</svg>
					<div className="bc-splash-sheen" />
				</div>

				{/* Kinetic wordmark: BibleComment */}
				<div
					className="font-lora text-3xl sm:text-4xl font-bold tracking-tight flex items-baseline"
					aria-hidden="true"
				>
					{BRAND_LETTERS.map((char, index) => (
						<span
							key={`${char}-${index}`}
							className={`bc-splash-letter inline-block ${
								index < 5
									? "text-slate-900 dark:text-slate-100"
									: "text-brand dark:text-sky-400"
							}`}
							style={{ animationDelay: `${index * 32}ms` }}
						>
							{char}
						</span>
					))}
				</div>

				{/* Golden underline sweep with leading glint */}
				<div className="relative mt-2.5 h-[3px] w-48 overflow-visible rounded-full">
					<div className="bc-splash-rule" />
					<span className="bc-splash-glint" />
				</div>

				{/* Tagline */}
				<p className="bc-splash-tagline mt-3 text-xs sm:text-sm font-medium tracking-[0.18em] uppercase text-slate-500 dark:text-slate-400">
					Leia · Comente · Discuta
				</p>
			</div>
		</div>
	);
}
