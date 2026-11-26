// Capture of Bible chapters from pesquisa.biblia.com.br. Dependency-free
// CommonJS so scripts/import-bible-chapters.js can require() it and vitest can
// test it.
//
// The site splits a chapter into pages of 10 verses (?page=N, rel="next").
// Reading only the first page is what truncated Acts, 2Co, Gl and Fp in the
// original import, so a chapter is only returned once every page was read and
// the numbering has no holes.

const ENTITIES = { nbsp: " ", quot: '"', amp: "&", lt: "<", gt: ">", apos: "'" };
const MAX_PAGES = 30; // Psalm 119 has 176 verses = 18 pages.

function decodeEntities(text) {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, name) => {
    if (name[0] === "#") {
      const hex = name[1].toLowerCase() === "x";
      return String.fromCodePoint(parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10));
    }
    const decoded = ENTITIES[name.toLowerCase()];
    if (decoded === undefined) throw new Error(`entidade HTML desconhecida: ${match}`);
    return decoded;
  });
}

function normalizeText(text) {
  return text.normalize("NFC").replace(/\s+/g, " ").trim();
}

function parseVersePage(html, chapter) {
  const verses = [];
  const items = html.matchAll(/<li\b([^>]*\bclass="versiculoTexto"[^>]*)>([\s\S]*?)<\/li>/g);
  for (const [, attrs, body] of items) {
    if (Number(/data-capitulo="(\d+)"/.exec(attrs)?.[1]) !== chapter) continue;
    const number = Number(/data-versiculo="(\d+)"/.exec(attrs)?.[1]);
    // The text sits between the hidden "|Book c:v|" label and the tool icons.
    const content = /<\/span>([\s\S]*?)<img\b[^>]*\bbibleTool\b/.exec(
      body.slice(body.search(/<span\b[^>]*>\s*\|/)),
    );
    if (!number || !content) throw new Error(`marcação inesperada no capítulo ${chapter}`);
    const text = normalizeText(
      decodeEntities(content[1].replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "")),
    );
    verses.push({ number, text });
  }
  const next = /<a\b[^>]*\bhref="([^"]+)"[^>]*\brel="next"/.exec(html);
  return { verses, nextUrl: next ? decodeEntities(next[1]) : null };
}

async function collectChapter(fetchHtml, url, chapter) {
  const verses = [];
  const visited = new Set();
  for (let next = url; next; ) {
    if (visited.has(next) || visited.size >= MAX_PAGES) {
      throw new Error(`paginação repetida ou longa demais: ${next}`);
    }
    visited.add(next);
    const page = parseVersePage(await fetchHtml(next), chapter);
    verses.push(...page.verses);
    next = page.nextUrl;
  }
  if (verses.length === 0) throw new Error(`nenhum versículo em ${url}`);
  verses.forEach((verse, i) => {
    if (verse.number !== i + 1) {
      throw new Error(`capítulo ${chapter}: esperado ${i + 1}, veio ${verse.number} (${url})`);
    }
    if (!verse.text) throw new Error(`versículo ${chapter}:${verse.number} vazio (${url})`);
  });
  return verses;
}

function planChapter(dbVerses, siteVerses) {
  const existing = new Map(dbVerses.map((v) => [v.verseNumber, v.text]));
  const missing = [];
  const mismatches = [];
  for (const { number, text } of siteVerses) {
    if (!existing.has(number)) missing.push({ number, text });
    else if (normalizeText(existing.get(number)) !== text) {
      mismatches.push({ number, db: existing.get(number), site: text });
    }
  }
  const inSource = new Set(siteVerses.map((v) => v.number));
  const extraInDb = [...existing.keys()].filter((n) => !inSource.has(n)).sort((a, b) => a - b);
  return { missing, mismatches, extraInDb };
}

module.exports = { parseVersePage, collectChapter, planChapter };
