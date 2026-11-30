"use client";

import { usePathname } from "next/navigation";
import { useBookNav } from "@/contexts/BookNavContext";
import { chapterFromPath } from "@/lib/bible-nav";
import { useBooks } from "./useBooks";

/** The header's way into the books (md up; phones use the tab bar). Says where you are. */
export function BookNavButton() {
  const { isOpen, toggle } = useBookNav();
  const current = chapterFromPath(usePathname());
  const { books } = useBooks(current != null);
  const book = current ? books.find((b) => b.abbrev === current.abbrev) : undefined;
  const label = current && book ? `${book.name} ${current.chapter}` : "Livros";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      title="Escolher livro e capítulo"
      data-testid="header-books-button"
      data-tour="livros-link"
      className="hidden md:inline-flex h-9 flex-shrink-0 items-center gap-2 rounded-lg border border-slate-200 px-3 text-[13px] font-semibold text-slate-700 transition-colors hover:border-brand hover:text-brand dark:border-slate-700 dark:text-slate-200"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="text-brand">
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      </svg>
      <span className="max-w-[170px] truncate whitespace-nowrap">{label}</span>
      <span aria-hidden="true" className="text-[10px] text-slate-400">▼</span>
    </button>
  );
}
