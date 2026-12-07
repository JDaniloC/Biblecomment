"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { Button, buttonClass } from "@/components/Button";
import { Logo } from "@/components/Logo";
import {
	DISMISSED_KEY,
	INSTALLED_KEY,
	IN_APP_KEY,
	isAndroidBrowser,
	isOwnAppReferrer,
	shouldSuggestInstall,
} from "@/lib/install-banner";

// Written out in full so Next inlines it at build time.
const STORE_URL = process.env.NEXT_PUBLIC_PLAY_STORE_URL?.trim() || null;

/** Chrome's `beforeinstallprompt`, which TypeScript's DOM types leave out. */
interface PromptEvent extends Event {
	prompt: () => Promise<unknown>;
	userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type Offer = PromptEvent | "installed" | null;

// The browser's events are caught when this module loads, not in an effect, so
// one that arrives before hydration is not lost.
let offer: Offer = null;
const subscribers = new Set<() => void>();

function setOffer(next: Offer) {
	offer = next;
	subscribers.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
	subscribers.add(notify);
	return () => {
		subscribers.delete(notify);
	};
}

const getOffer = () => offer;
const getServerOffer = (): Offer => null;

/** Storage may be full or blocked; the strip then only forgets, never breaks. */
function remember(key: string, value: string | null) {
	try {
		if (value === null) localStorage.removeItem(key);
		else localStorage.setItem(key, value);
	} catch {
		// Nothing to do: it closes for this visit anyway.
	}
}

if (typeof window !== "undefined") {
	window.addEventListener("beforeinstallprompt", (event) => {
		if (!isAndroidBrowser(navigator.userAgent)) return;
		// Keeps Chrome's own mini-bar off the tab bar, also while snoozed.
		event.preventDefault();
		// Chrome only offers what is not installed: it was uninstalled.
		remember(INSTALLED_KEY, null);
		setOffer(event as PromptEvent);
	});
	window.addEventListener("appinstalled", () => {
		remember(INSTALLED_KEY, "1");
		setOffer("installed");
	});
}

interface Stored {
	inApp: boolean;
	installed: boolean;
	dismissedAt: string | null;
}

function readStored(): Stored {
	const inApp =
		window.matchMedia("(display-mode: standalone)").matches ||
		isOwnAppReferrer(document.referrer) ||
		sessionStorage.getItem(IN_APP_KEY) === "1";
	if (inApp) {
		// A reload loses the referrer. And the installed app shares storage with
		// the browser, so the browser tab stops asking too.
		sessionStorage.setItem(IN_APP_KEY, "1");
		localStorage.setItem(INSTALLED_KEY, "1");
	}
	return {
		inApp,
		installed: localStorage.getItem(INSTALLED_KEY) === "1",
		dismissedAt: localStorage.getItem(DISMISSED_KEY),
	};
}

export function InstallBannerView({
	storeUrl,
	canPrompt,
	helpOpen,
	onInstall,
	onToggleHelp,
	onStoreClick,
	onDismiss,
}: {
	storeUrl: string | null;
	canPrompt: boolean;
	helpOpen: boolean;
	onInstall: () => void;
	onToggleHelp: () => void;
	onStoreClick: () => void;
	onDismiss: () => void;
}) {
	const needsHelp = !storeUrl && !canPrompt;

	return (
		<aside
			aria-label="Instalar o aplicativo"
			data-testid="install-banner"
			className="bc-install-banner w-full border-b border-brand/30 bg-brand/10 px-3 py-2"
		>
			<div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1">
				<Logo width={28} height={28} className="w-7 h-7 shrink-0" />
				<p className="m-0 grow basis-20 text-[13px] font-medium text-slate-700 dark:text-slate-200">
					{storeUrl
						? "Bible Comment está na Play Store."
						: "Instale o Bible Comment no celular."}
				</p>
				{/* One row where it fits. On a narrow screen with large text the two
            buttons drop together to a second line instead of leaving it. */}
				<div className="ml-auto flex items-center gap-3">
					{storeUrl ? (
						<a
							href={storeUrl}
							onClick={onStoreClick}
							className={buttonClass({
								variant: "primary",
								size: "sm",
								className: "no-underline whitespace-nowrap",
							})}
						>
							Instalar
						</a>
					) : canPrompt ? (
						<Button
							type="button"
							variant="primary"
							size="sm"
							className="whitespace-nowrap"
							onClick={onInstall}
						>
							Instalar
						</Button>
					) : (
						<Button
							type="button"
							variant="primary"
							size="sm"
							className="whitespace-nowrap"
							aria-expanded={helpOpen}
							aria-controls="install-banner-help"
							onClick={onToggleHelp}
						>
							Como instalar
						</Button>
					)}
					<Button
						type="button"
						variant="ghost"
						size="icon"
						aria-label="Dispensar sugestão de instalação"
						onClick={onDismiss}
					>
						<span aria-hidden="true">✕</span>
					</Button>
				</div>
			</div>
			{needsHelp && (
				<p
					id="install-banner-help"
					hidden={!helpOpen}
					className="mx-auto mt-1.5 max-w-6xl text-[13px] text-slate-700 dark:text-slate-200"
				>
					No menu do navegador (⋮ ou ☰), toque em “Instalar app” ou “Adicionar
					à tela inicial”.
				</p>
			)}
		</aside>
	);
}

/** Suggests installing, in Android browsers only. Rules in lib/install-banner. */
export function InstallBanner() {
	const pathname = usePathname();
	const { data: session, status } = useSession();
	const offered = useSyncExternalStore(subscribe, getOffer, getServerOffer);
	const [stored, setStored] = useState<Stored | null>(null);
	const [closed, setClosed] = useState(false);
	const [helpOpen, setHelpOpen] = useState(false);
	const prompting = useRef(false);

	useEffect(() => {
		try {
			setStored(readStored());
		} catch {
			// Without storage a dismissal could not be remembered: never suggest.
		}
	}, []);

	if (!stored || closed || status === "loading" || offered === "installed") {
		return null;
	}
	const suggest = shouldSuggestInstall({
		userAgent: navigator.userAgent,
		inApp: stored.inApp,
		installed: stored.installed && !offered,
		dismissedAt: stored.dismissedAt,
		now: Date.now(),
		pathname,
		unverifiedEmail: status === "authenticated" && !session.user.emailVerified,
		storeUrl: STORE_URL,
	});
	if (!suggest) return null;

	const snooze = () => {
		remember(DISMISSED_KEY, String(Date.now()));
		setClosed(true);
	};

	const install = async () => {
		if (!offered || prompting.current) return;
		prompting.current = true;
		try {
			await offered.prompt();
			const { outcome } = await offered.userChoice;
			if (outcome === "accepted") {
				remember(INSTALLED_KEY, "1");
				setClosed(true);
			} else {
				snooze();
			}
		} catch {
			// The browser refused to open it: the menu instructions take over.
		} finally {
			prompting.current = false;
			// The event works once. `appinstalled` may have replaced it already.
			if (offer === offered) setOffer(null);
		}
	};

	return (
		<InstallBannerView
			storeUrl={STORE_URL}
			canPrompt={Boolean(offered)}
			helpOpen={helpOpen}
			onInstall={install}
			onToggleHelp={() => setHelpOpen((open) => !open)}
			onStoreClick={snooze}
			onDismiss={snooze}
		/>
	);
}
