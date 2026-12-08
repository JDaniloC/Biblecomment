/**
 * scripts/convert-comment-sources.js writes the approved sources into stored
 * comments. Everything here is invented, and the only database is in memory.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { countedLength, findSourceMarkers } from "./comment-sources";

interface Entry {
	id: string;
	oldText: string;
	newText: string;
}

type Mode = "map" | "corrections" | "rollback";

interface Result {
	pending: string[];
	done: string[];
	changed: string[];
	missing: string[];
	written: string[];
	unmatched: string[];
	backup: string | null;
}

interface Script {
	parseArgs(argv: string[]): {
		mode: Mode;
		file: string;
		apply: boolean;
		backup: string | null;
		allowRemote: boolean;
	};
	validateEntries(data: unknown, mode: Mode): Entry[];
	assertOutsideRepository(target: string, label: string): void;
	assertBackupFolder(folder: string): void;
	checkMongoUri(
		uri: string | undefined,
		options: { allowRemote: boolean },
	): { remote: boolean };
	writeBackupFile(
		folder: string,
		database: string,
		entries: Entry[],
		now: Date,
	): string;
	convert(input: {
		collection: unknown;
		entries: Entry[];
		apply?: boolean;
		writeBackup?: (entries: Entry[]) => string;
	}): Promise<Result>;
	run(argv: string[], env: Record<string, string | undefined>): Promise<number>;
}

const script = createRequire(import.meta.url)(
	"../../scripts/convert-comment-sources.js",
) as Script;

const REPOSITORY = path.resolve(__dirname, "../../..");

const ids = ["a", "b", "c", "d"].map((letter) => letter.repeat(24));

const entry = (index: number, overrides: Partial<Entry> = {}): Entry => ({
	id: ids[index],
	oldText: `Frase inventada ${index}.\n(Ana Reis, Quietude, p. 3)`,
	newText: `Frase inventada ${index}.\n[Fonte: Ana Reis, Quietude, p. 3]`,
	...overrides,
});

interface Stored {
	id: string;
	text: string;
}

/** The two calls the script makes on a collection, over an array. */
function fakeCollection(
	rows: Stored[],
	onWrite = () => {
		// Most tests have nothing to do between the read and the write.
	},
) {
	const docs = rows.map((row) => ({ ...row }));
	const find = (_id: unknown) => docs.find((doc) => doc.id === String(_id));
	const updateOne = vi.fn(
		(
			filter: { _id: unknown; text: string },
			update: { $set: { text: string } },
		) =>
			// Inside an executor, a throwing onWrite still rejects.
			new Promise<{ matchedCount: number }>((resolve) => {
				const doc = find(filter._id);
				// A string id matches nothing with the native driver.
				const matched =
					typeof filter._id !== "string" && doc?.text === filter.text;
				onWrite();
				if (matched && doc) doc.text = update.$set.text;
				resolve({ matchedCount: matched ? 1 : 0 });
			}),
	);
	return {
		docs,
		updateOne,
		findOne: (filter: { _id: unknown }) =>
			Promise.resolve(
				typeof filter._id === "string" ? null : (find(filter._id) ?? null),
			),
		text: (index: number) => docs.find((doc) => doc.id === ids[index])?.text,
	};
}

describe("parseArgs", () => {
	it("is a dry run unless --apply is given", () => {
		expect(script.parseArgs(["--map", "m.json"])).toEqual({
			mode: "map",
			file: "m.json",
			apply: false,
			backup: null,
			allowRemote: false,
		});
		expect(
			script.parseArgs([
				"--corrections",
				"c.json",
				"--apply",
				"--backup",
				"b",
				"--allow-remote",
			]),
		).toMatchObject({
			mode: "corrections",
			apply: true,
			backup: "b",
			allowRemote: true,
		});
		expect(script.parseArgs(["--rollback", "r.json", "--apply"])).toMatchObject(
			{
				mode: "rollback",
				apply: true,
			},
		);
	});

	it.each([
		["no mode", []],
		["two modes", ["--map", "a", "--rollback", "b"]],
		["an unknown flag", ["--map", "a", "--force"]],
		["a stray value", ["--map", "a", "b"]],
		["a mode without a file", ["--map", "--apply"]],
		["--apply without --backup", ["--map", "a", "--apply"]],
		[
			"--apply of corrections without --backup",
			["--corrections", "a", "--apply"],
		],
		["--backup on a rollback", ["--rollback", "a", "--backup", "b"]],
	])("refuses %s", (_label, argv) => {
		expect(() => script.parseArgs(argv)).toThrow();
	});
});

describe("path guards", () => {
	it("keeps the files out of the repository, which is public", () => {
		for (const inside of [
			REPOSITORY,
			path.join(REPOSITORY, "map.json"),
			path.join(REPOSITORY, "nextjs", "backups", "new"),
		]) {
			expect(() => script.assertOutsideRepository(inside, "--map")).toThrow(
				/repository/,
			);
			expect(() => script.assertBackupFolder(inside)).toThrow(/repository/);
		}
		expect(() =>
			script.assertOutsideRepository(
				path.join(os.homedir(), "map.json"),
				"--map",
			),
		).not.toThrow();
	});

	it("keeps the backup out of the temporary folder, which gets cleared", () => {
		expect(() =>
			script.assertBackupFolder(path.join(os.tmpdir(), "copies")),
		).toThrow(/temporary/);
		expect(() =>
			script.assertBackupFolder(path.join(os.homedir(), "biblecomment-copies")),
		).not.toThrow();
	});
});

describe("checkMongoUri", () => {
	const REMOTE = "mongodb+srv://user:secret@cluster.example.test/app";

	it("takes a local database", () => {
		expect(
			script.checkMongoUri("mongodb://127.0.0.1:27017/x", {
				allowRemote: false,
			}),
		).toEqual({
			remote: false,
		});
	});

	it("needs --allow-remote for any other", () => {
		expect(() => script.checkMongoUri(REMOTE, { allowRemote: false })).toThrow(
			/--allow-remote/,
		);
		expect(script.checkMongoUri(REMOTE, { allowRemote: true })).toEqual({
			remote: true,
		});
	});

	it("refuses a missing URI and one with two @", () => {
		expect(() =>
			script.checkMongoUri(undefined, { allowRemote: true }),
		).toThrow();
		expect(() =>
			script.checkMongoUri("mongodb://u:p@ss@127.0.0.1/x", {
				allowRemote: true,
			}),
		).toThrow(/@/);
	});
});

describe("validateEntries of a conversion map", () => {
	const validate = (...entries: Entry[]) =>
		script.validateEntries(entries, "map");

	it("accepts text that only gained marker syntax", () => {
		const entries = [
			entry(0),
			entry(1, {
				oldText: "Frase — Rute Nunes.",
				newText: "Frase [Fonte: Rute Nunes].",
			}),
		];

		expect(validate(...entries)).toEqual(entries);
	});

	it("refuses an empty map and anything that is not a list", () => {
		expect(() => validate()).toThrow();
		expect(() =>
			script.validateEntries({ entries: [entry(0)] }, "map"),
		).toThrow();
		expect(() => script.validateEntries([null], "map")).toThrow();
	});

	it.each<[string, Partial<Entry>]>([
		["a bad id", { id: "123" }],
		["an empty text", { oldText: "" }],
		["no change at all", { newText: entry(0).oldText }],
		[
			"a changed word",
			{ newText: "Frase trocada 0.\n[Fonte: Ana Reis, Quietude, p. 3]" },
		],
		[
			"a lost punctuation mark",
			{ newText: "Frase inventada 0.\n[Fonte: Ana Reis Quietude, p. 3]" },
		],
		[
			"a lost line break",
			{ newText: "Frase inventada 0. [Fonte: Ana Reis, Quietude, p. 3]" },
		],
		[
			"an added character",
			{ newText: "Frase inventada 0.!\n[Fonte: Ana Reis, Quietude, p. 3]" },
		],
		[
			"an unclosed marker",
			{ newText: "Frase inventada 0.\n[Fonte: Ana Reis, Quietude, p. 3" },
		],
		["no marker", { newText: "Frase inventada 0\nAna Reis, Quietude, p. 3" }],
		[
			"an empty marker",
			{
				newText:
					"Frase inventada 0.\n[Fonte: ][Fonte: Ana Reis, Quietude, p. 3]",
			},
		],
		[
			"a source over two line breaks",
			{
				oldText: "Ana Reis\nQuietude\np. 3",
				newText: "[Fonte: Ana Reis\nQuietude\np. 3]",
			},
		],
		[
			"a source over 300 characters",
			{ oldText: "a".repeat(300), newText: `[Fonte: ${"a".repeat(300)}]` },
		],
		[
			"more than 1000 counted characters",
			{
				oldText: `${"a".repeat(1001)} (Ana)`,
				newText: `${"a".repeat(1001)} [Fonte: Ana]`,
			},
		],
	])("refuses %s", (_label, change) => {
		expect(() => validate(entry(0, change))).toThrow();
	});

	it("refuses the same id twice", () => {
		expect(() => validate(entry(0), entry(1, { id: ids[0] }))).toThrow(
			/twice|repeated/,
		);
	});

	it("names the entry and never quotes its text", () => {
		const bad = entry(0, { newText: "Palavra-secreta [Fonte: X]" });

		expect(() => validate(bad)).toThrow(new RegExp(ids[0]));
		expect(() => validate(bad)).not.toThrow(/secreta|inventada/);
	});

	// The script has its own copy of the marker rules: they must agree.
	it("counts markers as the application does", () => {
		const text = `${"a".repeat(999)} [Fonte: Obra [Ed. Azul], p. 3]`;

		expect(findSourceMarkers(text)).toHaveLength(1);
		expect(countedLength(text)).toBe(1000);
		expect(
			validate(
				entry(0, {
					oldText: `${"a".repeat(999)} (Obra [Ed. Azul], p. 3)`,
					newText: text,
				}),
			),
		).toHaveLength(1);
	});
});

describe("validateEntries of corrections and of a backup", () => {
	it("lets a correction change words and skips the ones that change nothing", () => {
		const entries = script.validateEntries(
			[
				{ id: ids[0], oldText: "Jo 3:61", newText: "Jo 3:16", note: "ignored" },
				{ id: ids[1], oldText: "igual", newText: "igual" },
			],
			"corrections",
		);

		expect(entries).toEqual([
			{ id: ids[0], oldText: "Jo 3:61", newText: "Jo 3:16" },
		]);
	});

	it("still checks the ids and the texts of corrections", () => {
		expect(() =>
			script.validateEntries(
				[{ id: "x", oldText: "a", newText: "b" }],
				"corrections",
			),
		).toThrow();
		expect(() =>
			script.validateEntries(
				[{ id: ids[0], oldText: "a", newText: "" }],
				"corrections",
			),
		).toThrow();
	});

	// The driver stores half of a surrogate pair as U+FFFD: what was written
	// would no longer equal the backup, and the rollback would skip it.
	it.each<[Mode, (entries: Entry[]) => unknown]>([
		["map", (entries) => entries],
		["corrections", (entries) => entries],
		["rollback", (entries) => ({ version: 1, entries })],
	])(
		"refuses, in --%s, a text the database cannot store as written",
		(mode, file) => {
			const cut = {
				id: ids[0],
				oldText: "Frase (Ana) \ud83d",
				newText: "Frase [Fonte: Ana] \ud83d",
			};

			expect(() => script.validateEntries(file([cut]), mode)).toThrow(
				/Unicode/,
			);
			expect(() =>
				script.validateEntries(
					file([{ ...cut, oldText: "a", newText: "b \udc00" }]),
					mode,
				),
			).toThrow(/Unicode/);
		},
	);

	it("does not let a correction blank a comment, yet restores whatever was there", () => {
		const blanked = [{ id: ids[0], oldText: "Frase", newText: " \n  " }];

		expect(() => script.validateEntries(blanked, "corrections")).toThrow(
			/blank/,
		);
		expect(
			script.validateEntries(
				{
					version: 1,
					entries: [{ id: ids[0], oldText: " ", newText: "Frase" }],
				},
				"rollback",
			),
		).toHaveLength(1);
	});

	it("rolls back only from a backup file", () => {
		const backup = {
			version: 1,
			database: "x",
			createdAt: "",
			entries: [entry(0)],
		};

		expect(script.validateEntries(backup, "rollback")).toEqual([entry(0)]);
		expect(() => script.validateEntries([entry(0)], "rollback")).toThrow(
			/backup/,
		);
		expect(() =>
			script.validateEntries({ ...backup, version: 2 }, "rollback"),
		).toThrow();
	});
});

describe("convert", () => {
	const entries = [entry(0), entry(1), entry(2), entry(3)];
	/** One to do, one done, one edited since, and the fourth deleted. */
	const rows = (): Stored[] => [
		{ id: ids[0], text: entries[0].oldText },
		{ id: ids[1], text: entries[1].newText },
		{ id: ids[2], text: "Editado depois." },
	];

	it("writes nothing on a dry run", async () => {
		const collection = fakeCollection(rows());
		const writeBackup = vi.fn(() => "file");

		const result = await script.convert({ collection, entries, writeBackup });

		expect(result).toMatchObject({
			pending: [ids[0]],
			done: [ids[1]],
			changed: [ids[2]],
			missing: [ids[3]],
			written: [],
			backup: null,
		});
		expect(collection.updateOne).not.toHaveBeenCalled();
		expect(writeBackup).not.toHaveBeenCalled();
	});

	it("changes only the comments that still hold the old text", async () => {
		const order: string[] = [];
		const collection = fakeCollection(rows(), () => order.push("write"));
		const writeBackup = vi.fn((saved: Entry[]) => {
			order.push("backup");
			return `saved ${saved.length}`;
		});

		const result = await script.convert({
			collection,
			entries,
			apply: true,
			writeBackup,
		});

		// The copy comes first, and holds what is already converted too, so that
		// any one file undoes everything.
		expect(order).toEqual(["backup", "write"]);
		expect(writeBackup).toHaveBeenCalledWith([entries[0], entries[1]]);
		expect(result).toMatchObject({
			written: [ids[0]],
			unmatched: [],
			done: [ids[0], ids[1]],
			pending: [],
			changed: [ids[2]],
			backup: "saved 2",
		});
		expect([0, 1, 2].map(collection.text)).toEqual([
			entries[0].newText,
			entries[1].newText,
			"Editado depois.",
		]);
	});

	it("makes no backup when there is nothing left to do", async () => {
		const collection = fakeCollection([
			{ id: ids[0], text: entries[0].newText },
		]);
		const writeBackup = vi.fn(() => "file");

		await script.convert({
			collection,
			entries: [entries[0]],
			apply: true,
			writeBackup,
		});

		expect(writeBackup).not.toHaveBeenCalled();
		expect(collection.updateOne).not.toHaveBeenCalled();
	});

	it("writes nothing if the backup cannot be written", async () => {
		const collection = fakeCollection(rows());
		const writeBackup = () => {
			throw new Error("disk full");
		};

		await expect(
			script.convert({ collection, entries, apply: true, writeBackup }),
		).rejects.toThrow("disk full");
		expect(collection.updateOne).not.toHaveBeenCalled();
	});

	it("restores the old texts from a backup", async () => {
		const collection = fakeCollection(rows());
		let saved: Entry[] = [];
		await script.convert({
			collection,
			entries,
			apply: true,
			writeBackup: (copy) => {
				saved = copy;
				return "file";
			},
		});

		const reversed = saved.map(({ id, oldText, newText }) => ({
			id,
			oldText: newText,
			newText: oldText,
		}));
		const result = await script.convert({
			collection,
			entries: reversed,
			apply: true,
		});

		expect(result.written).toEqual([ids[0], ids[1]]);
		expect([0, 1].map(collection.text)).toEqual([
			entries[0].oldText,
			entries[1].oldText,
		]);
	});

	it("applies a correction only to an exact match", async () => {
		const collection = fakeCollection([
			{ id: ids[0], text: "Jo 3:61" },
			{ id: ids[1], text: "Jo 3:61 " },
		]);
		const corrections = [0, 1].map((i) => ({
			id: ids[i],
			oldText: "Jo 3:61",
			newText: "Jo 3:16",
		}));

		const result = await script.convert({
			collection,
			entries: corrections,
			apply: true,
		});

		expect(result.written).toEqual([ids[0]]);
		expect([0, 1].map(collection.text)).toEqual(["Jo 3:16", "Jo 3:61 "]);
	});
});

describe("writeBackupFile", () => {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "bc-copy-"));
	afterAll(() => fs.rmSync(folder, { recursive: true, force: true }));

	it("writes a new file named after the moment, and never overwrites one", () => {
		const now = new Date("2026-03-04T05:06:07Z");

		const file = script.writeBackupFile(
			path.join(folder, "new"),
			"app",
			[entry(0)],
			now,
		);

		expect(path.basename(file)).toBe(
			"comment-sources-backup-20260304-050607.json",
		);
		expect(JSON.parse(fs.readFileSync(file, "utf8"))).toEqual({
			version: 1,
			database: "app",
			createdAt: "2026-03-04T05:06:07.000Z",
			entries: [entry(0)],
		});
		expect(() =>
			script.writeBackupFile(path.join(folder, "new"), "app", [], now),
		).toThrow();
		expect(
			script.validateEntries(
				JSON.parse(fs.readFileSync(file, "utf8")),
				"rollback",
			),
		).toEqual([entry(0)]);
	});
});

describe("against a real database", () => {
	let server: MongoMemoryServer;
	let uri: string;
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "bc-map-"));
	const mapFile = path.join(folder, "map.json");
	const WHEN = new Date("2026-01-02T03:04:05Z");

	const connected = async <T>(
		work: (db: NonNullable<typeof mongoose.connection.db>) => Promise<T>,
	) => {
		const connection = await mongoose.createConnection(uri).asPromise();
		try {
			if (!connection.db) throw new Error("no database");
			return await work(connection.db);
		} finally {
			await connection.close();
		}
	};

	const objectId = (index: number) => new mongoose.mongo.ObjectId(ids[index]);

	beforeAll(async () => {
		server = await MongoMemoryServer.create();
		uri = server.getUri("biblecomment-conversion");
		fs.writeFileSync(mapFile, JSON.stringify([entry(0)]));
		await connected((db) =>
			db.collection("comments").insertMany(
				[0, 1].map((i) => ({
					_id: objectId(i),
					text: entry(0).oldText,
					verified: true,
					updatedAt: WHEN,
				})),
			),
		);
	}, 120_000);

	afterAll(async () => {
		await server.stop();
		fs.rmSync(folder, { recursive: true, force: true });
	}, 120_000);

	const silently = async (argv: string[]) => {
		const lines: string[] = [];
		const record = (line: unknown) => {
			lines.push(String(line));
		};
		const log = vi.spyOn(console, "log").mockImplementation(record);
		const warn = vi.spyOn(console, "warn").mockImplementation(record);
		try {
			const code = await script.run(argv, { MONGODB_URI: uri });
			return { code, output: lines.join("\n") };
		} finally {
			log.mockRestore();
			warn.mockRestore();
		}
	};

	it("stops at a database with no users", async () => {
		await expect(silently(["--map", mapFile])).rejects.toThrow(/users/);
	}, 60_000);

	it("reports a dry run by id, without any text", async () => {
		await connected((db) =>
			db.collection("users").insertOne({ username: "alice" }),
		);

		const { code, output } = await silently(["--map", mapFile]);

		expect(code).toBe(0);
		expect(output).toContain("1 pending");
		expect(output).toContain(ids[0]);
		expect(output).not.toContain("inventada");
	}, 60_000);

	it("changes the text of that comment only, and not its date", async () => {
		await connected(async (db) => {
			const collection = db.collection("comments");

			const result = await script.convert({
				collection,
				entries: [entry(0)],
				apply: true,
			});

			expect(result.written).toEqual([ids[0]]);
			expect(await collection.findOne({ _id: objectId(0) })).toEqual({
				_id: objectId(0),
				text: entry(0).newText,
				verified: true,
				updatedAt: WHEN,
			});
			expect((await collection.findOne({ _id: objectId(1) }))?.text).toBe(
				entry(0).oldText,
			);
		});
	}, 60_000);

	it("exits with 2 when a comment is not as the map expects", async () => {
		const other = path.join(folder, "other.json");
		fs.writeFileSync(other, JSON.stringify([entry(2)]));

		const { code, output } = await silently(["--map", other]);

		expect(code).toBe(2);
		expect(output).toContain("1 missing");
	}, 60_000);

	it("applies with a backup and rolls back from it, from the command line", async () => {
		const stored = () =>
			connected(
				async (db) =>
					(await db.collection("comments").findOne({ _id: objectId(1) }))?.text,
			);
		const list = path.join(folder, "second.json");
		fs.writeFileSync(list, JSON.stringify([{ ...entry(0), id: ids[1] }]));
		const copies = path.join(folder, "copies");
		// The test may only write under the temporary folder: look elsewhere for it.
		const tmpdir = vi
			.spyOn(os, "tmpdir")
			.mockReturnValue(path.join(folder, "elsewhere"));

		try {
			const applied = await silently([
				"--map",
				list,
				"--apply",
				"--backup",
				copies,
			]);
			expect(applied.code).toBe(0);
			expect(await stored()).toBe(entry(0).newText);

			const [name] = fs.readdirSync(copies);
			const undone = await silently([
				"--rollback",
				path.join(copies, name),
				"--apply",
			]);
			expect(undone.code).toBe(0);
			expect(await stored()).toBe(entry(0).oldText);
		} finally {
			tmpdir.mockRestore();
		}
	}, 60_000);

	it("does not quote a broken file back", async () => {
		const broken = path.join(folder, "broken.json");
		fs.writeFileSync(broken, '[{"oldText": segredo}]');

		await expect(silently(["--map", broken])).rejects.toThrow(/JSON/);
		await expect(silently(["--map", broken])).rejects.not.toThrow(/segredo/);
	});

	// An editor that saves in the Windows code page would otherwise have its
	// accents written to the database as U+FFFD.
	it("refuses a file that is not UTF-8, and takes one with a byte order mark", async () => {
		const list = [{ id: ids[3], oldText: "Plain.", newText: "Oração." }];
		const ansi = path.join(folder, "ansi.json");
		fs.writeFileSync(ansi, JSON.stringify(list), "latin1");
		const marked = path.join(folder, "marked.json");
		fs.writeFileSync(marked, `﻿${JSON.stringify(list)}`);

		await expect(silently(["--corrections", ansi])).rejects.toThrow(/UTF-8/);
		expect((await silently(["--corrections", marked])).output).toContain(
			"1 missing",
		);
	}, 60_000);

	it("says where the backup is before writing, in case the run breaks off", async () => {
		const two = ["e", "f"].map((letter, i) => ({
			...entry(i),
			id: letter.repeat(24),
		}));
		const list = path.join(folder, "two.json");
		fs.writeFileSync(list, JSON.stringify(two));
		const copies = path.join(folder, "copies-broken");
		await connected(async (db) => {
			await db.collection("comments").insertMany(
				two.map(({ id, oldText }) => ({
					_id: new mongoose.mongo.ObjectId(id),
					text: oldText,
				})),
			);
			// The database refuses the second write, halfway through the run.
			await db.command({
				collMod: "comments",
				validator: { text: { $ne: two[1].newText } },
			});
		});
		const tmpdir = vi
			.spyOn(os, "tmpdir")
			.mockReturnValue(path.join(folder, "elsewhere"));
		const lines: string[] = [];
		const log = vi.spyOn(console, "log").mockImplementation((line) => {
			lines.push(line);
		});

		try {
			await expect(
				script.run(["--map", list, "--apply", "--backup", copies], {
					MONGODB_URI: uri,
				}),
			).rejects.toThrow(/validation/);
			expect(lines.join("\n")).toContain(
				path.join(copies, fs.readdirSync(copies)[0]),
			);
		} finally {
			log.mockRestore();
			tmpdir.mockRestore();
			await connected((db) =>
				db.command({ collMod: "comments", validator: {} }),
			);
		}
	}, 60_000);

	// A driver error can quote the URI, password and all. Its parser no longer
	// does, so the quote is simulated to keep testing the script's own removal.
	it("does not quote the connection string back", async () => {
		const uri = "mongodb://user:segredo@/app";
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const connect = vi
			.spyOn(mongoose, "connect")
			.mockRejectedValue(new Error(`Invalid connection string "${uri}"`));

		try {
			await expect(
				script.run(["--map", mapFile, "--allow-remote"], { MONGODB_URI: uri }),
			).rejects.toThrow(/^Invalid connection string "MONGODB_URI"$/);
		} finally {
			connect.mockRestore();
			warn.mockRestore();
		}
	}, 60_000);
});
