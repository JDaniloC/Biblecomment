import { describe, it, expect } from "vitest";
import { parseVersePage, collectChapter, planChapter } from "./chapter";

const verseLi = (chapter: number, n: number, body: string) => `
  <li style="flex-grow:4;" class="versiculoTexto" data-livro="Atos" data-capitulo="${chapter}" data-versiculo="${n}" id="at${chapter}${n}">
    <a href="https://site.test/at/${chapter}/${n}">
    <sub style='font-style: italic;'>${n}</sub></a>
    &nbsp;
    <span style="opacity:0; float:right;">|Atos ${chapter}:${n}|</span>
    ${body}\t\t\t<br>
    &nbsp; &nbsp; <img class="tools bibleTool" src="tool.png" title="Detalhes..." alt="" tool="RA at ${chapter} ${n}" />
  </li>`;

const nextLink = (url: string) =>
  `<a class="page-link" href="${url}" rel="next" aria-label="Próximo">&rsaquo;</a>`;

describe("parseVersePage", () => {
  it("extracts number and text, without headings or page chrome", () => {
    const html = `<ul><li class="bold">Paulo em Tessalônica</li></ul>
      <ul>${verseLi(17, 1, "Tendo passado por Anfípolis.")}${verseLi(17, 2, "Paulo foi procurá-los,")}</ul>`;
    expect(parseVersePage(html, 17).verses).toEqual([
      { number: 1, text: "Tendo passado por Anfípolis." },
      { number: 2, text: "Paulo foi procurá-los," },
    ]);
  });

  it("keeps all of a verse that has inner markup and line breaks", () => {
    const html = verseLi(2, 25, "Porque <i>Davi</i> diz:<br>\n Diante de mim &quot;via&quot; o Senhor.");
    expect(parseVersePage(html, 2).verses).toEqual([
      { number: 25, text: 'Porque Davi diz: Diante de mim "via" o Senhor.' },
    ]);
  });

  it("ignores verses from another chapter", () => {
    const html = verseLi(17, 34, "Fim.") + verseLi(18, 1, "Depois disto.");
    expect(parseVersePage(html, 17).verses).toEqual([{ number: 34, text: "Fim." }]);
  });

  it("returns the next page URL, or null on the last page", () => {
    expect(parseVersePage(nextLink("https://site.test/at/17?page=2"), 17).nextUrl)
      .toBe("https://site.test/at/17?page=2");
    expect(parseVersePage("<ul></ul>", 17).nextUrl).toBeNull();
  });
});

describe("collectChapter", () => {
  const site = (pages: Record<string, string>) => async (url: string) => {
    if (!(url in pages)) throw new Error(`404 ${url}`);
    return pages[url];
  };

  it("follows every page of the chapter", async () => {
    const verses = await collectChapter(
      site({
        "u": verseLi(17, 1, "Um.") + nextLink("u?page=2"),
        "u?page=2": verseLi(17, 2, "Dois."),
      }),
      "u",
      17,
    );
    expect(verses.map((v) => v.number)).toEqual([1, 2]);
  });

  it("fails when a verse number is skipped", async () => {
    await expect(
      collectChapter(site({ u: verseLi(17, 1, "Um.") + verseLi(17, 3, "Três.") }), "u", 17),
    ).rejects.toThrow(/17.*esperado 2/);
  });

  it("fails when the chapter has no verses", async () => {
    await expect(collectChapter(site({ u: "<html></html>" }), "u", 17)).rejects.toThrow(/nenhum/);
  });

  it("fails when a verse has no text", async () => {
    await expect(collectChapter(site({ u: verseLi(17, 1, "") }), "u", 17)).rejects.toThrow(/vazio/);
  });

  it("fails instead of looping when pagination points back", async () => {
    await expect(
      collectChapter(site({ u: verseLi(17, 1, "Um.") + nextLink("u") }), "u", 17),
    ).rejects.toThrow(/repetida/);
  });
});

describe("planChapter", () => {
  it("lists only missing verses and reports differing existing ones", () => {
    const plan = planChapter(
      [
        { verseNumber: 1, text: "Um. " },
        { verseNumber: 2, text: "Texto antigo." },
      ],
      [
        { number: 1, text: "Um." },
        { number: 2, text: "Dois." },
        { number: 3, text: "Três." },
      ],
    );
    expect(plan.missing).toEqual([{ number: 3, text: "Três." }]);
    expect(plan.mismatches).toEqual([{ number: 2, db: "Texto antigo.", site: "Dois." }]);
    expect(plan.extraInDb).toEqual([]);
  });

  it("reports verses the database has beyond the source", () => {
    const plan = planChapter([{ verseNumber: 2, text: "x" }], [{ number: 1, text: "Um." }]);
    expect(plan.extraInDb).toEqual([2]);
  });
});
