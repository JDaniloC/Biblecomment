import { describe, it, expect } from "vitest";
import { adjacentChapter, chapterFromPath, chapterHref, filterBooks, groupBooks, type NavBook } from "./bible-nav";

const books: NavBook[] = [
  { abbrev: "gn", name: "Gênesis", chapters: 50, group: "Pentateuco", testament: "VT" },
  { abbrev: "ex", name: "Êxodo", chapters: 40, group: "Pentateuco", testament: "VT" },
  { abbrev: "js", name: "Josué", chapters: 24, group: "Históricos", testament: "VT" },
  { abbrev: "mt", name: "Mateus", chapters: 28, group: "Evangelhos", testament: "NT" },
];

describe("adjacentChapter", () => {
  it("steps inside a book", () => {
    expect(adjacentChapter(books, "gn", 2, 1)).toEqual({ abbrev: "gn", name: "Gênesis", chapter: 3 });
    expect(adjacentChapter(books, "gn", 2, -1)).toEqual({ abbrev: "gn", name: "Gênesis", chapter: 1 });
  });

  it("crosses into the next book, and back into the last chapter of the previous one", () => {
    expect(adjacentChapter(books, "gn", 50, 1)).toEqual({ abbrev: "ex", name: "Êxodo", chapter: 1 });
    expect(adjacentChapter(books, "ex", 1, -1)).toEqual({ abbrev: "gn", name: "Gênesis", chapter: 50 });
  });

  it("is null at both ends of the list and for a book that is not in it", () => {
    expect(adjacentChapter(books, "gn", 1, -1)).toBeNull();
    expect(adjacentChapter(books, "mt", 28, 1)).toBeNull();
    expect(adjacentChapter(books, "ap", 1, 1)).toBeNull();
  });

  it("with only the current book known, stays inside it", () => {
    expect(adjacentChapter([books[0]], "gn", 50, 1)).toBeNull();
    expect(adjacentChapter([books[0]], "gn", 49, 1)?.chapter).toBe(50);
  });
});

describe("chapterFromPath and chapterHref", () => {
  it("reads the chapter a reading page shows", () => {
    expect(chapterFromPath("/verses/gn/2")).toEqual({ abbrev: "gn", chapter: 2 });
    expect(chapterFromPath("/verses/1co/13")).toEqual({ abbrev: "1co", chapter: 13 });
  });

  it("decodes an abbreviation the browser percent-encoded", () => {
    expect(chapterFromPath("/verses/j%C3%B3/1")).toEqual({ abbrev: "jó", chapter: 1 });
    expect(chapterFromPath("/verses/%E0%A4%A/1")).toBeNull(); // malformed
  });

  it("is null anywhere else", () => {
    expect(chapterFromPath("/home")).toBeNull();
    expect(chapterFromPath("/verses/gn")).toBeNull();
    expect(chapterFromPath("/verses/gn/abc")).toBeNull();
  });

  it("builds the reading page address", () => {
    expect(chapterHref({ abbrev: "ex", chapter: 1 })).toBe("/verses/ex/1");
  });
});

describe("filterBooks", () => {
  it("ignores case and accents, and matches the abbreviation", () => {
    expect(filterBooks(books, "genesis").map((b) => b.abbrev)).toEqual(["gn"]);
    expect(filterBooks(books, "ÊXO").map((b) => b.abbrev)).toEqual(["ex"]);
    expect(filterBooks(books, "mt").map((b) => b.abbrev)).toEqual(["mt"]);
  });

  it("keeps everything for a blank search", () => {
    expect(filterBooks(books, "  ")).toHaveLength(books.length);
  });
});

describe("groupBooks", () => {
  it("groups by testament and group, in the order the books come", () => {
    expect(groupBooks(books).map((s) => [s.testament, s.groups.map((g) => [g.group, g.books.length])])).toEqual([
      ["VT", [["Pentateuco", 2], ["Históricos", 1]]],
      ["NT", [["Evangelhos", 1]]],
    ]);
  });
});
