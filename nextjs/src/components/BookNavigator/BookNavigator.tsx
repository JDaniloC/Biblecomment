"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useBookNav } from "@/contexts/BookNavContext";
import { chapterFromPath, chapterHref, filterBooks, groupBooks } from "@/lib/bible-nav";
import type { Book } from "@/domain/entities/Book";
import { useBooks } from "./useBooks";
import { useTodayReading } from "./useTodayReading";

const TESTAMENT_LABEL: Record<string, string> = {
  VT: "Antigo Testamento",
  NT: "Novo Testamento",
};

/** Pick a book and a chapter without leaving the page you are on. */
export function BookNavigator() {
  const { isOpen, close } = useBookNav();
  const pathname = usePathname();

  // Any navigation (a chapter picked here, a tab, the browser's back) closes it.
  useEffect(() => close(), [pathname, close]);

  return isOpen ? <Panel pathname={pathname} /> : null;
}

function Panel({ pathname }: { pathname: string }) {
  const { close } = useBookNav();
  const { books, failed } = useBooks();
  const today = useTodayReading();
  const current = chapterFromPath(pathname);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(current?.abbrev ?? null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  // On phones the keyboard would cover half the sheet: only focus from md up.
  useEffect(() => {
    if (window.matchMedia("(min-width: 768px)").matches) searchRef.current?.focus();
  }, []);

  // Start at the book being read.
  const currentAbbrev = current?.abbrev;
  useEffect(() => {
    if (!books.length || !currentAbbrev) return;
    listRef.current
      ?.querySelector(`[data-nav-book="${currentAbbrev}"]`)
      ?.scrollIntoView({ block: "start" });
  }, [books.length, currentAbbrev]);

  const filtered = filterBooks(books, query);
  // A search that leaves a single book opens it right away.
  const open = query.trim() && filtered.length === 1 ? filtered[0].abbrev : expanded;

  function renderBook(book: Book) {
    const isOpenBook = open === book.abbrev;
    const isCurrent = current?.abbrev === book.abbrev;
    return (
      <li key={book.abbrev} data-nav-book={book.abbrev}>
        <button
          type="button"
          data-testid={`nav-book-${book.abbrev}`}
          aria-expanded={isOpenBook}
          onClick={() => setExpanded(isOpenBook ? null : book.abbrev)}
          className={`flex w-full items-center gap-2 rounded-md px-3 py-2.5 md:py-1.5 text-left text-sm transition hover:bg-slate-50 dark:hover:bg-slate-800 ${
            isCurrent
              ? "font-semibold text-brand"
              : "text-slate-700 dark:text-slate-200"
          }`}
        >
          <span className="flex-1 truncate">{book.name}</span>
          <span aria-hidden="true" className="text-xs text-slate-400">
            {isOpenBook ? "▾" : "▸"}
          </span>
        </button>
        {isOpenBook && (
          <div className="grid grid-cols-6 gap-1 px-3 pb-3 pt-1">
            {Array.from({ length: book.chapters }, (_, i) => i + 1).map((chapter) => {
              const here = isCurrent && current?.chapter === chapter;
              return (
                <Link
                  key={chapter}
                  href={chapterHref({ abbrev: book.abbrev, chapter })}
                  prefetch={false}
                  onClick={close}
                  aria-label={`${book.name} ${chapter}`}
                  aria-current={here ? "page" : undefined}
                  className={`rounded-md border py-2 md:py-1.5 text-center text-sm no-underline transition ${
                    here
                      ? "border-brand bg-brand font-semibold text-white"
                      : "border-slate-200 text-slate-600 hover:border-brand hover:text-brand dark:border-slate-700 dark:text-slate-300"
                  }`}
                >
                  {chapter}
                </Link>
              );
            })}
          </div>
        )}
      </li>
    );
  }

  return (
    // On phones it stops above the tab bar, so Livros closes it and the other tabs work.
    <div className="fixed inset-x-0 top-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-[60] md:bottom-0 md:top-[calc(68px/var(--bc-text-scale,1))]">
      <div
        data-testid="book-navigator-backdrop"
        aria-hidden="true"
        onClick={close}
        className="absolute inset-0 bg-black/40 md:bg-black/20"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Livros"
        data-testid="book-navigator"
        className="absolute inset-x-0 bottom-0 flex h-[88%] flex-col rounded-t-2xl bg-white dark:bg-slate-900 md:inset-y-0 md:right-auto md:h-auto md:w-[320px] md:rounded-none md:border-r md:border-slate-200 md:shadow-xl md:dark:border-slate-700"
      >
        <div className="flex items-center gap-2 px-4 pb-2 pt-3">
          <h2 className="flex-1 text-base font-bold text-slate-800 dark:text-slate-100">Livros</h2>
          <button
            type="button"
            onClick={close}
            aria-label="Fechar livros"
            className="h-9 w-9 rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            ✕
          </button>
        </div>
        <div className="px-4 pb-3">
          <label htmlFor="book-navigator-search" className="sr-only">
            Buscar livro
          </label>
          <input
            id="book-navigator-search"
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar livro..."
            className="w-full rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-base md:text-sm text-slate-800 outline-none focus:border-brand dark:border-slate-700 dark:text-slate-100"
          />
        </div>
        {today && !query && (
          <Link
            href={chapterHref(today)}
            onClick={close}
            data-testid="book-navigator-today"
            className="mx-4 mb-2 block rounded-lg bg-orange-50 px-3 py-2 no-underline dark:bg-orange-950/20"
          >
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-orange-600 dark:text-orange-400">
              Leitura de hoje
            </span>
            <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
              {today.bookName} {today.chapter}
            </span>
          </Link>
        )}
        <div ref={listRef} className="flex-1 overflow-y-auto overscroll-contain px-1 pb-4">
          {failed && !books.length ? (
            <p className="px-3 py-4 text-sm text-slate-500">
              Não foi possível carregar os livros. Feche e abra para tentar de novo.
            </p>
          ) : !books.length ? (
            <p className="px-3 py-4 text-sm text-slate-400">Carregando…</p>
          ) : !filtered.length ? (
            <p className="px-3 py-4 text-sm text-slate-500">Nenhum livro encontrado.</p>
          ) : (
            groupBooks(filtered).map((section) => (
              <section key={section.testament}>
                <p className="px-3 pb-1 pt-3 text-[10px] font-bold uppercase tracking-[1.2px] text-slate-400">
                  {TESTAMENT_LABEL[section.testament] ?? section.testament}
                </p>
                {section.groups.map((group) => (
                  <div key={group.group}>
                    <p className="px-3 pb-0.5 pt-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {group.group}
                    </p>
                    <ul>{group.books.map(renderBook)}</ul>
                  </div>
                ))}
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
