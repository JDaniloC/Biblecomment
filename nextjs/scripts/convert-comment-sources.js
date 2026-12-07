/**
 * One-off: write the approved "[Fonte: …]" conversion (--map), or an approved
 * list of typo corrections (--corrections), into the comments collection, and
 * undo either one from its backup (--rollback).
 *
 *   node scripts/convert-comment-sources.js --map <file>         [--apply --backup <folder>] [--allow-remote]
 *   node scripts/convert-comment-sources.js --corrections <file> [--apply --backup <folder>] [--allow-remote]
 *   node scripts/convert-comment-sources.js --rollback <file>    [--apply] [--allow-remote]
 *
 * The lists hold comment text and this repository is public: they, and the
 * backups, stay outside it. MONGODB_URI comes from the environment.
 *
 * Safety:
 *   - Dry run unless --apply is given.
 *   - A comment is written only while its text is exactly the one in the list;
 *     only `text` is set (no updatedAt, no mentions, `verified` kept). Only the
 *     comments collection is written, never discussions: their snapshots keep
 *     the text that the stored excerpt offsets point into.
 *   - Before the first write, a backup of every comment that is, or is about to
 *     be, converted: any one backup file undoes everything.
 *   - Local URIs only (scripts/safety.js) unless --allow-remote, which prints a
 *     banner and, with --apply, waits 10s before connecting.
 *   - Output holds counts, ids and paths, never comment text.
 *
 * Exit code: 0 clean, 1 error, 2 finished with comments changed or missing.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const mongoose = require("mongoose");
const { assertLocalMongoUri } = require("./safety");

const { ObjectId } = mongoose.mongo;

const TAG = "comment-sources";
const USAGE =
  "usage: node scripts/convert-comment-sources.js (--map <file> | --corrections <file> | --rollback <file>) [--apply] [--backup <folder>] [--allow-remote]";
const MODES = { "--map": "map", "--corrections": "corrections", "--rollback": "rollback" };
const REPOSITORY = path.resolve(__dirname, "..", "..");

// The marker rules of src/lib/comment-sources.ts, repeated here because this
// script runs without a build; its test holds the two together.
const MARKER = /\[Fonte: ?((?:[^\[\]]|\[[^\[\]]*\])*)\]/g;
const MAX_SOURCE_LENGTH = 300;
const MAX_EXEMPT_LENGTH = 600;
const MAX_LENGTH = 1000;
/** What a conversion may take out of a text, besides adding the markers. */
const REMOVABLE = new Set(["(", ")", ".", "—", " "]);

function parseArgs(argv) {
  const options = { mode: null, file: null, apply: false, backup: null, allowRemote: false };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === "--apply") options.apply = true;
    else if (flag === "--allow-remote") options.allowRemote = true;
    else if (flag === "--backup" || Object.hasOwn(MODES, flag)) {
      const value = argv[(i += 1)];
      if (!value || value.startsWith("--")) throw new Error(`${flag} needs a path`);
      if (flag === "--backup") {
        options.backup = value;
      } else {
        if (options.mode) throw new Error("give only one of --map, --corrections, --rollback");
        options.mode = MODES[flag];
        options.file = value;
      }
    } else {
      throw new Error(`unknown argument: ${flag}`);
    }
  }
  if (!options.mode) throw new Error("give one of --map, --corrections, --rollback");
  if (options.mode === "rollback") {
    if (options.backup) throw new Error("--rollback takes no --backup");
  } else if (options.apply && !options.backup) {
    throw new Error("--apply needs --backup <folder>");
  }
  return options;
}

// ── Where the files may be ──────────────────────────────────────────────────

/** `target` with links and short names resolved, even if it does not exist yet. */
function realPath(target) {
  let existing = path.resolve(target);
  const rest = [];
  while (!fs.existsSync(existing) && path.dirname(existing) !== existing) {
    rest.unshift(path.basename(existing));
    existing = path.dirname(existing);
  }
  return path.join(fs.realpathSync.native(existing), ...rest);
}

function isInside(folder, target) {
  const relative = path.relative(realPath(folder), realPath(target));
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function assertOutsideRepository(target, label) {
  if (isInside(REPOSITORY, target)) {
    throw new Error(`${label} must be outside the repository, which is public`);
  }
}

function assertBackupFolder(folder) {
  assertOutsideRepository(folder, "--backup");
  if (isInside(os.tmpdir(), folder)) {
    throw new Error("--backup must not be under the temporary folder, which gets cleared");
  }
}

function checkMongoUri(uri, { allowRemote }) {
  if (!uri) throw new Error("MONGODB_URI is not set");
  // An unescaped '@' in a password would be quoted back as part of a host.
  if (uri.indexOf("@") !== uri.lastIndexOf("@")) {
    throw new Error("MONGODB_URI has more than one '@': write the ones in the password as %40");
  }
  try {
    assertLocalMongoUri(uri, TAG);
    return { remote: false };
  } catch (err) {
    if (allowRemote) return { remote: true };
    throw new Error(`${err.message} Pass --allow-remote to run against a non-local database.`);
  }
}

// ── What the lists may hold ─────────────────────────────────────────────────

const words = (text) =>
  (text.replace(/\[Fonte:/g, " ").match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).join(" ");

/** False for half a surrogate pair, which the driver would store as U+FFFD. */
const storable = (text) => Buffer.from(text, "utf8").toString("utf8") === text;

/** True when `to` is `from` with nothing but removable characters taken out. */
function onlyRemoves(from, to) {
  let i = 0;
  for (const ch of from.split("")) {
    if (i < to.length && ch === to[i]) i += 1;
    else if (!REMOVABLE.has(ch)) return false;
  }
  return i === to.length;
}

/** Why a converted text is not acceptable, or null. */
function conversionProblem(oldText, newText) {
  if (words(oldText) !== words(newText)) return "the words differ";
  const markers = [...newText.matchAll(MARKER)];
  if (markers.length === 0) return "no source marker";
  if (markers.length !== newText.split("[Fonte:").length - 1) return "a marker is not closed";
  for (const [marker, body] of markers) {
    if (marker.length - "[Fonte:]".length > MAX_SOURCE_LENGTH) return "a source is too long";
    if (marker.split("\n").length > 2) return "a source has two line breaks";
    if (!/[\p{L}\p{N}]/u.test(body)) return "a source is empty";
  }
  if (!onlyRemoves(oldText, newText.replace(MARKER, "$1"))) {
    return "characters were added, or more than ( ) . — and spaces were removed";
  }
  const exempt = markers.reduce((total, [marker]) => total + marker.length, 0);
  if (newText.length - Math.min(exempt, MAX_EXEMPT_LENGTH) > MAX_LENGTH) {
    return "too long, even without the sources";
  }
  return null;
}

/** The entries to work on, or an error naming every bad one (never its text). */
function validateEntries(data, mode) {
  let list = data;
  if (mode === "rollback") {
    if (data?.version !== 1 || !Array.isArray(data.entries)) {
      throw new Error("--rollback takes a backup file written by this script");
    }
    list = data.entries;
  }
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error("the file must hold a list of {id, oldText, newText}");
  }

  const problems = [];
  const seen = new Set();
  const entries = [];
  list.forEach((item, index) => {
    const { id, oldText, newText } = item ?? {};
    const validId = typeof id === "string" && /^[0-9a-f]{24}$/i.test(id);
    const fail = (why) => problems.push(`entry ${index}${validId ? ` (${id})` : ""}: ${why}`);

    if (!validId) return fail("id is not 24 hex characters");
    if (seen.has(id.toLowerCase())) return fail("id repeated");
    seen.add(id.toLowerCase());
    if (typeof oldText !== "string" || typeof newText !== "string" || !oldText || !newText) {
      return fail("oldText and newText must be non-empty");
    }
    // Stored differently than written, it could not be found to roll it back.
    if (!storable(oldText) || !storable(newText)) return fail("a text is not valid Unicode");
    if (oldText === newText) {
      // The corrections list keeps the comments that needed none.
      return mode === "corrections" ? undefined : fail("the texts are equal");
    }
    // Not in a rollback, which restores whatever was there.
    if (mode === "corrections" && !newText.trim()) return fail("newText is blank");
    const problem = mode === "map" ? conversionProblem(oldText, newText) : null;
    if (problem) return fail(problem);
    return entries.push({ id, oldText, newText });
  });

  if (problems.length > 0) {
    throw new Error(`${problems.length} bad entries, nothing done:\n${problems.join("\n")}`);
  }
  return entries;
}

// ── Reading and writing ─────────────────────────────────────────────────────

function writeBackupFile(folder, database, entries, now) {
  const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
  const file = path.join(folder, `comment-sources-backup-${stamp}.json`);
  const backup = { version: 1, database, createdAt: now.toISOString(), entries };
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(backup, null, 2), { flag: "wx" });
  return file;
}

async function classify(collection, entries) {
  const groups = { pending: [], done: [], changed: [], missing: [] };
  for (const { id, oldText, newText } of entries) {
    const doc = await collection.findOne({ _id: new ObjectId(id) }, { projection: { text: 1 } });
    let state = "changed";
    if (!doc) state = "missing";
    else if (doc.text === oldText) state = "pending";
    else if (doc.text === newText) state = "done";
    groups[state].push(id);
  }
  return groups;
}

/**
 * Where every entry stands; with `apply`, the pending ones are written first
 * and the answer is where they stand afterwards.
 */
async function convert({ collection, entries, apply = false, writeBackup }) {
  const before = await classify(collection, entries);
  const result = { ...before, written: [], unmatched: [], backup: null };
  if (!apply || before.pending.length === 0) return result;

  const converted = new Set([...before.pending, ...before.done]);
  if (writeBackup) {
    result.backup = await writeBackup(entries.filter(({ id }) => converted.has(id)));
  }
  const pending = new Set(before.pending);
  for (const { id, oldText, newText } of entries.filter((e) => pending.has(e.id))) {
    const { matchedCount } = await collection.updateOne(
      { _id: new ObjectId(id), text: oldText },
      { $set: { text: newText } },
    );
    (matchedCount === 0 ? result.unmatched : result.written).push(id);
  }
  return { ...result, ...(await classify(collection, entries)) };
}

// ── Command line ────────────────────────────────────────────────────────────

const log = (message) => console.log(`[${TAG}] ${message}`);

function readJson(file) {
  const bytes = fs.readFileSync(file);
  let raw;
  try {
    // Also drops a byte order mark.
    raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Read leniently, each accent of an ANSI file would be written as U+FFFD.
    throw new Error("the file is not UTF-8: save it as UTF-8");
  }
  try {
    return JSON.parse(raw);
  } catch {
    // The parser's message quotes the file, which holds comment text.
    throw new Error("the file is not valid JSON");
  }
}

/** Hosts only: credentials end at the last '@'. */
function describeHosts(uri) {
  const noScheme = uri.replace(/^mongodb(\+srv)?:\/\//i, "");
  return noScheme.slice(noScheme.lastIndexOf("@") + 1).split(/[/?]/, 1)[0] || "(unknown)";
}

async function warnRemote(uri, apply) {
  const bar = "!".repeat(72);
  console.warn(`\n${bar}`);
  console.warn(`[${TAG}] !!! REMOTE DATABASE — --allow-remote is set`);
  console.warn(`[${TAG}] !!!   hosts: ${describeHosts(uri)}`);
  console.warn(`[${TAG}] !!!   mode : ${apply ? "APPLY — this run WRITES" : "dry run (no writes)"}`);
  console.warn(`${bar}\n`);
  if (!apply) return;
  console.warn(`[${TAG}] !!! About to WRITE. Ctrl+C within 10 seconds to abort.`);
  await new Promise((resolve) => setTimeout(resolve, 10000));
}

function report(result, apply) {
  if (apply) log(`written: ${result.written.length}`);
  if (result.unmatched.length > 0) {
    log(`not written, the text changed meanwhile: ${result.unmatched.join(", ")}`);
  }
  const states = ["pending", "done", "changed", "missing"];
  log(states.map((state) => `${result[state].length} ${state}`).join(", "));
  for (const state of states) {
    if (result[state].length > 0) log(`  ${state}: ${result[state].join(", ")}`);
  }
}

function exitCode(result, apply) {
  if (apply && result.pending.length > 0) return 1;
  return result.changed.length + result.missing.length > 0 ? 2 : 0;
}

/** Runs the command line and answers with the exit code; errors are thrown. */
async function run(argv, env) {
  const options = parseArgs(argv);
  const { mode, apply, backup } = options;
  assertOutsideRepository(options.file, `--${mode}`);
  if (backup) assertBackupFolder(backup);
  let entries = validateEntries(readJson(options.file), mode);
  // Rolling back is the same work in the other direction.
  if (mode === "rollback") {
    entries = entries.map(({ id, oldText, newText }) => ({ id, oldText: newText, newText: oldText }));
  }

  const uri = env.MONGODB_URI;
  if (checkMongoUri(uri, options).remote) await warnRemote(uri, apply);

  mongoose.set("strictQuery", false);
  await mongoose
    .connect(uri, { maxPoolSize: 1, serverSelectionTimeoutMS: 15000 })
    .catch((err) => {
      // The driver quotes a URI it cannot parse, password and all.
      throw new Error(err.message.split(uri).join("MONGODB_URI"));
    });
  try {
    const { db } = mongoose.connection;
    if (!db) throw new Error("no database connection");
    if (!(await db.collection("users").findOne({}, { projection: { _id: 1 } }))) {
      throw new Error("the users collection is empty: is this the right database?");
    }

    log(`--${mode}: ${entries.length} comments, database ${db.databaseName}`);
    log(apply ? "APPLY" : "dry run: nothing is written");
    const result = await convert({
      collection: db.collection("comments"),
      entries,
      apply,
      writeBackup:
        mode === "rollback"
          ? undefined
          : (saved) => {
              const file = writeBackupFile(backup, db.databaseName, saved, new Date());
              // Said now, not at the end: the run may break off between writes.
              log(`backup: ${file}`);
              return file;
            },
    });
    report(result, apply);
    return exitCode(result, apply);
  } finally {
    await mongoose.disconnect();
  }
}

module.exports = {
  parseArgs,
  validateEntries,
  assertOutsideRepository,
  assertBackupFolder,
  checkMongoUri,
  writeBackupFile,
  convert,
  run,
};

if (require.main === module) {
  run(process.argv.slice(2), process.env).then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      console.error(`[${TAG}] ${err.message}`);
      console.error(`[${TAG}] ${USAGE}`);
      process.exitCode = 1;
    },
  );
}
