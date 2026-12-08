"use client";

import {
	createContext,
	useCallback,
	useContext,
	useMemo,
	useState,
} from "react";

interface BookNavContextValue {
	/** The books panel: a left drawer from md up, a bottom sheet on phones. */
	isOpen: boolean;
	toggle: () => void;
	close: () => void;
}

const BookNavContext = createContext<BookNavContextValue | null>(null);

export function useBookNav(): BookNavContextValue {
	const ctx = useContext(BookNavContext);
	if (!ctx) throw new Error("useBookNav must be used within BookNavProvider");
	return ctx;
}

/**
 * Renders its children only where there is a books panel to open, which is
 * inside the root layout. For a page that Next can render without it.
 */
export function InsideBookNav({ children }: { children: React.ReactNode }) {
	return useContext(BookNavContext) ? <>{children}</> : null;
}

export function BookNavProvider({ children }: { children: React.ReactNode }) {
	const [isOpen, setOpen] = useState(false);
	const toggle = useCallback(() => setOpen((v) => !v), []);
	const close = useCallback(() => setOpen(false), []);
	const value = useMemo(
		() => ({ isOpen, toggle, close }),
		[isOpen, toggle, close],
	);
	return (
		<BookNavContext.Provider value={value}>{children}</BookNavContext.Provider>
	);
}
