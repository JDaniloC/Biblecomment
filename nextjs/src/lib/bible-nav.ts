// Pure helpers for moving around the books: the navigator panel, the chapter
// arrows, the keyboard and the swipe all go through these.
import type { Book } from "@/domain/entities/Book";

export type NavBook = Pick<Book, "abbrev" | "name" | "chapters" | "group" | "testament">;

export interface ChapterRef {
  abbrev: string;
  name: string;
  chapter: number;
}

/**
 * The chapter before or after this one, going into the neighbouring book at either
 * end when the list has it. `books` must be in Bible order.
 */
export function adjacentChapter(
  books: readonly NavBook[],
  abbrev: string,
  chapter: number,
  step: 1 | -1,
): ChapterRef | null {
  const index = books.findIndex((b) => b.abbrev === abbrev);
  if (index < 0) return null;
  const book = books[index];
  const target = chapter + step;
  if (target >= 1 && target <= book.chapters) return { abbrev, name: book.name, chapter: target };
  const other = books[index + step];
  if (!other || other.chapters < 1) return null;
  return { abbrev: other.abbrev, name: other.name, chapter: step === 1 ? 1 : other.chapters };
}

/** The chapter a reading page shows, from its path; null on any other page. */
export function chapterFromPath(pathname: string): { abbrev: string; chapter: number } | null {
  const match = /^\/(?:verses|chapter)\/([^/]+)\/(\d+)\/?$/.exec(pathname);
  if (!match) return null;
  try {
    return { abbrev: decodeURIComponent(match[1]), chapter: Number(match[2]) };
  } catch {
    return null; // a malformed escape in the address
  }
}

export function chapterHref(ref: { abbrev: string; chapter: number }): string {
  return `/verses/${ref.abbrev}/${ref.chapter}`;
}

const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function filterBooks<T extends NavBook>(books: readonly T[], query: string): T[] {
  const q = plain(query.trim());
  if (!q) return [...books];
  return books.filter((b) => plain(b.name).includes(q) || plain(b.abbrev).includes(q));
}

export interface TestamentSection<T> {
  testament: string;
  groups: { group: string; books: T[] }[];
}

export function groupBooks<T extends NavBook>(books: readonly T[]): TestamentSection<T>[] {
  const sections: TestamentSection<T>[] = [];
  for (const book of books) {
    let section = sections.find((s) => s.testament === book.testament);
    if (!section) sections.push((section = { testament: book.testament, groups: [] }));
    let group = section.groups.find((g) => g.group === book.group);
    if (!group) section.groups.push((group = { group: book.group, books: [] }));
    group.books.push(book);
  }
  return sections;
}
