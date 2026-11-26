/**
 * Fills missing Bible verses from pesquisa.biblia.com.br (version RA).
 * It only ever INSERTS verses that don't exist: existing documents keep their
 * _id and text, so comments linked to them are untouched.
 *
 * 1) Dry run (default): reads the site and the database, saves a plan file.
 *      node --env-file=.env scripts/import-bible-chapters.js at:1-28 tt:1-3
 *      node --env-file=.env scripts/import-bible-chapters.js at:17
 * 2) Apply: writes exactly what the reviewed plan file contains.
 *      node --env-file=.env scripts/import-bible-chapters.js --apply .bible-import/plan.json
 *
 * Include at least one chapter that already has verses for every book: matching
 * the stored text is what proves the source is the same translation.
 *
 * Plan files contain Bible text and are git-ignored.
 * See docs/bible-import.md.
 */

const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { collectChapter, planChapter } = require("../src/lib/bible-import/chapter");

const BASE_URL = "https://pesquisa.biblia.com.br/pt-BR/RA";
const PLAN_PATH = path.join(__dirname, "..", ".bible-import", "plan.json");
const DELAY_MS = 1000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchHtml(url) {
  await sleep(DELAY_MS);
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} em ${url}`);
  return res.text();
}

// "at:1-28" -> [{abbrev:"at", chapter:1}, ...]; "at:17" -> one chapter.
function parseTargets(args) {
  return args.flatMap((arg) => {
    const match = /^([^:]+):(\d+)(?:-(\d+))?$/.exec(arg);
    if (!match) throw new Error(`alvo inválido: "${arg}" (use livro:capítulo ou livro:ini-fim)`);
    const [, abbrev, first, last = first] = match;
    return Array.from({ length: last - first + 1 }, (_, i) => ({
      abbrev,
      chapter: Number(first) + i,
    }));
  });
}

async function buildPlan(db, targets) {
  const chapters = [];
  for (const { abbrev, chapter } of targets) {
    const siteVerses = await collectChapter(
      fetchHtml,
      `${BASE_URL}/${encodeURIComponent(abbrev)}/${chapter}`,
      chapter,
    );
    const dbVerses = await db.collection("verses").find({ abbrev, chapter }).toArray();
    const sample = dbVerses[0] ?? (await db.collection("verses").findOne({ abbrev }));
    if (!sample) throw new Error(`livro "${abbrev}" não existe no banco`);
    const entry = {
      abbrev,
      chapter,
      referencePrefix: sample.reference.replace(/\s*\d+:\d+$/, ""),
      inDb: dbVerses.length,
      inSource: siteVerses.length,
      ...planChapter(dbVerses, siteVerses),
    };
    console.log(
      `${abbrev} ${chapter}: banco=${entry.inDb} site=${entry.inSource} ` +
        `inserir=${entry.missing.length} divergentes=${entry.mismatches.length} ` +
        `sobrando=${entry.extraInDb.length}`,
    );
    chapters.push(entry);
  }
  fs.mkdirSync(path.dirname(PLAN_PATH), { recursive: true });
  fs.writeFileSync(PLAN_PATH, JSON.stringify({ chapters }, null, 2));
  const sum = (key) => chapters.reduce((total, c) => total + c[key].length, 0);
  console.log(
    `\nSIMULAÇÃO: ${sum("missing")} versículos a inserir, ${sum("mismatches")} divergentes, ` +
      `${sum("extraInDb")} só no banco. Nada foi gravado.\nPlano: ${PLAN_PATH}`,
  );
}

async function applyPlan(db, planFile) {
  const { chapters } = JSON.parse(fs.readFileSync(planFile, "utf8"));
  const ops = chapters.flatMap(({ abbrev, chapter, referencePrefix, missing }) =>
    missing.map(({ number, text }) => ({
      updateOne: {
        filter: { abbrev, chapter, verseNumber: number },
        update: {
          $setOnInsert: { reference: `${referencePrefix} ${chapter}:${number}`, text, __v: 0 },
        },
        upsert: true,
      },
    })),
  );
  if (ops.length === 0) return console.log("Nada a inserir.");
  const result = await db.collection("verses").bulkWrite(ops, { ordered: false });
  console.log(`inseridos: ${result.upsertedCount} de ${ops.length}`);

  // A book whose last chapter was never imported also has a short chapter count.
  for (const abbrev of new Set(chapters.map((c) => c.abbrev))) {
    const last = Math.max(...chapters.filter((c) => c.abbrev === abbrev).map((c) => c.chapter));
    const book = await db
      .collection("books")
      .updateOne({ abbrev, chapters: { $lt: last } }, { $set: { chapters: last } });
    if (book.modifiedCount) console.log(`livro ${abbrev}: agora com ${last} capítulos`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args[0] === "--apply";
  const targets = apply ? [] : parseTargets(args);
  if (apply ? !args[1] : targets.length === 0) {
    throw new Error("uso: ver o cabeçalho de scripts/import-bible-chapters.js");
  }
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI não definida");
  await mongoose.connect(process.env.MONGODB_URI);
  try {
    const { db, host } = mongoose.connection;
    console.log(`banco: ${db.databaseName} em ${host} | modo: ${apply ? "GRAVAÇÃO" : "simulação"}`);
    await (apply ? applyPlan(db, args[1]) : buildPlan(db, targets));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(`ERRO: ${err.message}`);
  process.exitCode = 1;
});
