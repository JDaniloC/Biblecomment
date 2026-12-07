import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
	findBibleReferences,
	referenceContext,
	referenceHref,
	referenceLabel,
	type RefContext,
} from "./bible-references";

// Every sentence here is invented; never paste real comments into this file.

const MT5: RefContext = { abbrev: "mt", chapter: 5 };

/** One "matched text => resolved reference" entry per link. */
function links(text: string, context: RefContext | null = MT5): string[] {
	return findBibleReferences(text, context).map(
		(ref) => `${text.slice(ref.start, ref.end)} => ${referenceLabel(ref)}`,
	);
}

describe("findBibleReferences: book + number", () => {
	it.each([
		["Compare com Mt 7:2 hoje.", ["Mt 7:2 => Mt 7:2"]],
		["Veja Atos 27:9-11.", ["Atos 27:9-11 => At 27:9-11"]],
		["Leia Salmos 103:8–9 com calma", ["Salmos 103:8–9 => Sl 103:8-9"]],
		["Está em 1Co 5:8 e pronto", ["1Co 5:8 => 1Co 5:8"]],
		["Está em 1 Co 5:8 e pronto", ["1 Co 5:8 => 1Co 5:8"]],
		[
			"Sobre isso, 1 Timóteo 2:5 e 2tm 1:7",
			["1 Timóteo 2:5 => 1Tm 2:5", "2tm 1:7 => 2Tm 1:7"],
		],
		["A cena de Jo 11: 3-6", ["Jo 11: 3-6 => Jo 11:3-6"]],
		["Leia Rm8:1", ["Rm8:1 => Rm 8:1"]],
		["Pense em Pv21:3", ["Pv21:3 => Pv 21:3"]],
		["A primeira parte, Rm 8:1b, basta", ["Rm 8:1b => Rm 8:1"]],
		["Gn 12 mostra o chamado", ["Gn 12 => Gn 12"]],
		["O sermão ocupa Mt 5-7.", ["Mt 5-7 => Mt 5-7"]],
		["A viagem de Lc 9:51-10:2", ["Lc 9:51-10:2 => Lc 9:51-10:2"]],
		[
			"Leia gênesis 3:15 e lv 16:2",
			["gênesis 3:15 => Gn 3:15", "lv 16:2 => Lv 16:2"],
		],
		["Gên. 3:15; Deut. 6:4", ["Gên. 3:15 => Gn 3:15", "Deut. 6:4 => Dt 6:4"]],
		["Rom. 8:1 e Mat. 6:9", ["Rom. 8:1 => Rm 8:1", "Mat. 6:9 => Mt 6:9"]],
		["Sal. 23:1 e Apoc. 1:8", ["Sal. 23:1 => Sl 23:1", "Apoc. 1:8 => Ap 1:8"]],
		["Efés 2:8 e Heb. 11:1", ["Efés 2:8 => Ef 2:8", "Heb. 11:1 => Hb 11:1"]],
		["Êx 3:14 ou Ex 3:14", ["Êx 3:14 => Êx 3:14", "Ex 3:14 => Êx 3:14"]],
		[
			"Cantares 2:1 é Cânticos 2:1",
			["Cantares 2:1 => Ct 2:1", "Cânticos 2:1 => Ct 2:1"],
		],
		[
			"Oséias 11:1, Miquéias 6:8",
			["Oséias 11:1 => Os 11:1", "Miquéias 6:8 => Mq 6:8"],
		],
		["O Salmo 23 consola", ["Salmo 23 => Sl 23"]],
		["Fl 4:4 e 1Pd 2:9", ["Fl 4:4 => Fp 4:4", "1Pd 2:9 => 1Pe 2:9"]],
		["Há muitos espaços em Mc    4:3", ["Mc    4:3 => Mc 4:3"]],
		["O maior capítulo é Sl 119:176", ["Sl 119:176 => Sl 119:176"]],
	])("%s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});

	it.each([
		["Jd 14 fala de Enoque", ["Jd 14 => Jd 1:14"]],
		["Leia Judas 14-15", ["Judas 14-15 => Jd 1:14-15"]],
		["Em 3Jo 4 há alegria", ["3Jo 4 => 3Jo 1:4"]],
		["Veja Ob 15 e Filemon 6", ["Ob 15 => Ob 1:15", "Filemon 6 => Fm 1:6"]],
		["Jd 1:6 também", ["Jd 1:6 => Jd 1:6"]],
	])("one-chapter book: %s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});
});

describe("findBibleReferences: verse markers", () => {
	it.each([
		["como diz o v. 13", ["v. 13 => Mt 5:13"]],
		["ver vv. 3-5", ["vv. 3-5 => Mt 5:3-5"]],
		["ver v 7 e (vs. 9)", ["v 7 => Mt 5:7", "vs. 9 => Mt 5:9"]],
		["ver vers. 9", ["vers. 9 => Mt 5:9"]],
		[
			"no verso 4 e nos versos 8-11",
			["verso 4 => Mt 5:4", "versos 8-11 => Mt 5:8-11"],
		],
		["o versículo 2", ["versículo 2 => Mt 5:2"]],
		["(v13) e V. 3", ["v13 => Mt 5:13", "V. 3 => Mt 5:3"]],
		["a parte v.4a", ["v.4a => Mt 5:4"]],
		["o verso 6:21 resume", ["verso 6:21 => Mt 6:21"]],
		["os versos de 7:3-5", ["7:3-5 => Mt 7:3-5"]],
	])("%s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});

	it("reads a range that ends in a later chapter", () => {
		expect(links("o trecho v.37-24:2", { abbrev: "mt", chapter: 23 })).toEqual([
			"v.37-24:2 => Mt 23:37-24:2",
		]);
	});
});

describe("findBibleReferences: chapter markers", () => {
	it.each([
		["repare no capítulo 8 adiante", ["capítulo 8 => Mt 8"]],
		["(cap. 15) e (cap.12)", ["cap. 15 => Mt 15", "cap.12 => Mt 12"]],
		["dois jejuns (cap 4 e 9).", ["cap 4 => Mt 4", "9 => Mt 9"]],
		["pelos capítulos 8-9 seguimos", ["capítulos 8-9 => Mt 8-9"]],
		["pelo capítulo 7:12, aprendemos", ["capítulo 7:12 => Mt 7:12"]],
	])("%s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});

	const GL3: RefContext = { abbrev: "gl", chapter: 3 };

	it.each([
		["a escada do cap. 28 de Gênesis", ["cap. 28 de Gênesis => Gn 28"]],
		[
			"o capítulo 4 do evangelho de João",
			["capítulo 4 do evangelho de João => Jo 4"],
		],
		[
			"o capítulo 9 do Evangelho de Lucas",
			["capítulo 9 do Evangelho de Lucas => Lc 9"],
		],
		["o cap. 61 do profeta Isaías", ["cap. 61 do profeta Isaías => Is 61"]],
		["os capítulos 7 e 8 de gênesis", ["capítulos 7 => Gn 7", "8 => Gn 8"]],
		["um hino de Isaías, capítulo 12", ["capítulo 12 => Is 12"]],
		["a cova em Daniel cap 6", ["cap 6 => Dn 6"]],
		[
			"tal qual o cap. 4 de Gênesis; o cap. 4 prova",
			["cap. 4 de Gênesis => Gn 4", "cap. 4 => Gn 4"],
		],
	])("takes the book named next to it: %s", (text, expected) => {
		expect(links(text, GL3)).toEqual(expected);
	});
});

describe("findBibleReferences: a verse qualified by another chapter or book", () => {
	const CO2: RefContext = { abbrev: "1co", chapter: 2 };

	it.each([
		["Em Mateus 6, verso 9, lemos", ["Mateus 6 => Mt 6", "verso 9 => Mt 6:9"]],
		["no capítulo 7, v. 2", ["capítulo 7 => 1Co 7", "v. 2 => 1Co 7:2"]],
		["o verso 3 do capítulo 8", ["verso 3 => 1Co 8:3", "capítulo 8 => 1Co 8"]],
		["o v. 5 de Isaías 53", ["v. 5 => Is 53:5", "Isaías 53 => Is 53"]],
		["o verso 6 de Malaquias encerra", []],
		["o v.7 em Ap 3:20", ["v.7 => 1Co 2:7", "Ap 3:20 => Ap 3:20"]],
	])("%s", (text, expected) => {
		expect(links(text, CO2)).toEqual(expected);
	});
});

describe("findBibleReferences: bare chapter:verse", () => {
	it.each([
		["convém reler 18:21-22", ["18:21-22 => Mt 18:21-22"]],
		["um aviso (7:15).", ["7:15 => Mt 7:15"]],
		["Cf. 6:9", ["6:9 => Mt 6:9"]],
		["Em 6:9 há uma oração", ["6:9 => Mt 6:9"]],
		["e na 6:9 também", ["6:9 => Mt 6:9"]],
		["o cobrador Mateus (10:3)", ["10:3 => Mt 10:3"]],
	])("%s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});

	it.each([
		["como diz Isaías (53:4)", ["53:4 => Is 53:4"]],
		["a carta aos Hebreus (11:1)", ["11:1 => Hb 11:1"]],
		["o traidor Judas (26:14)", ["26:14 => Mt 26:14"]],
		// A person or a book? Both readings exist, so neither is linked.
		["assim pregava João (3:2)", []],
	])("after a book name: %s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});
});

describe("findBibleReferences: lists", () => {
	it.each([
		["Mt 6:5 e 8:3", ["Mt 6:5 => Mt 6:5", "8:3 => Mt 8:3"]],
		["(At 4:12, 17:11)", ["At 4:12 => At 4:12", "17:11 => At 17:11"]],
		["Lc 6:29; 7:2", ["Lc 6:29 => Lc 6:29", "7:2 => Lc 7:2"]],
		["Gn 1:1, 3, 5", ["Gn 1:1 => Gn 1:1", "3 => Gn 1:3", "5 => Gn 1:5"]],
		[
			"os v. 3, 5 e 7 mostram",
			["v. 3 => Mt 5:3", "5 => Mt 5:5", "7 => Mt 5:7"],
		],
		["Rm6:4 e 11", ["Rm6:4 => Rm 6:4", "11 => Rm 6:11"]],
		[
			"(Dt 8:2-3, 6, 9-11)",
			["Dt 8:2-3 => Dt 8:2-3", "6 => Dt 8:6", "9-11 => Dt 8:9-11"],
		],
		["(Dt 8:7,9)", ["Dt 8:7 => Dt 8:7", "9 => Dt 8:9"]],
		["Lc 9:51-10:2, 4", ["Lc 9:51-10:2 => Lc 9:51-10:2", "4 => Lc 10:4"]],
		["Mt 5, 6 e 7.", ["Mt 5 => Mt 5", "6 => Mt 6", "7 => Mt 7"]],
		["Mt 5:7 e Lc 6:2", ["Mt 5:7 => Mt 5:7", "Lc 6:2 => Lc 6:2"]],
		["Jo 1:1, 1 Jo 4:8", ["Jo 1:1 => Jo 1:1", "1 Jo 4:8 => 1Jo 4:8"]],
		["v. 3 e 6:9", ["v. 3 => Mt 5:3", "6:9 => Mt 6:9"]],
		[
			"(2:4, 49:6, 8-9)",
			["2:4 => Is 2:4", "49:6 => Is 49:6", "8-9 => Is 49:8-9"],
		],
	])("%s", (text, expected) => {
		const context = text.startsWith("(2:4")
			? { abbrev: "is", chapter: 11 }
			: MT5;
		expect(links(text, context)).toEqual(expected);
	});

	it.each([
		["Mt 5:7; 3 coisas", ["Mt 5:7 => Mt 5:7"]],
		["Mt 5:7, 2 coisas", ["Mt 5:7 => Mt 5:7"]],
		["Mt 5:7, 12 anos depois", ["Mt 5:7 => Mt 5:7"]],
		["Mt 5:7, 2 anos", ["Mt 5:7 => Mt 5:7"]],
		["Mt 5:7, 12ª edição", ["Mt 5:7 => Mt 5:7"]],
		["Mt 5, 12 apóstolos", ["Mt 5 => Mt 5"]],
		// "5,7" may mean chapter 5 verse 7: only the chapter is safe.
		["Mt 5,7", ["Mt 5 => Mt 5"]],
		["ver v. 2,\n3. Outro ponto", ["v. 2 => Mt 5:2"]],
	])("stops the list: %s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});
});

describe("findBibleReferences: things that are not references", () => {
	const JR1: RefContext = { abbrev: "jr", chapter: 1 };

	it.each([
		"O culto começa às 18h.",
		"Saímos às 3:00 da tarde.",
		"A reunião é às 15:30.",
		"Das 9:30h em diante",
		"Veja a p. 860 do livro",
		"Está em Obra Tal, p.171.5",
		"Eram 5.000 homens",
		"Coletânea, v.3, p. 47",
		"Obra Tal, cap. 3, p. 40",
		"O capítulo 2 do livro Caminho a Cristo",
		"Fonte (TS 4:118).",
		"Fonte: Testemunhos Seletos 3:74.",
		"Fonte: Seletos 1:58.",
		"Um erro de digitação (Qz 3:1-2, 5)",
		"Outro erro (Hn 4:2-6)",
		"Fora do cânon (1Mc 2:3)",
		"Faltou o número em Pedro 2:9",
		"Os 4 primeiros são promessas",
		"Os 5 anos de seca",
		"Is there 3 of them? is 3",
		"Gn 51 não existe",
		"Gn 51:3 não existe",
		"Mt 5:200 não existe",
		"Sl 118:90 não existe",
		"o v. 0 não existe",
		"Sobraram 3/4 deles",
		"restam 12 cestos",
		"Mt 5.7 usa ponto",
		"Judas 30 moedas",
		"Gálatas, 2° semestre",
	])("%s", (text) => {
		expect(links(text, JR1)).toEqual([]);
	});
});

describe("findBibleReferences: wording that would mislead", () => {
	it.each([
		// part N of a series
		"Playlist, Levítico 2 de 9",
		// another work, a video position, a three-level citation
		"o cap. 2 de Patriarcas e Profetas",
		"o capítulo 2 de O Peregrino",
		"veja no minuto 12:30",
		"o link termina em ?t=1:30",
		"Autor antigo, obra 18:3:3",
		// the neighbouring chapter is not this one
		"o v. 6 do capítulo anterior",
		"Veremos no próximo capítulo o v. 7",
		// numbered letters written in words
		"a primeira carta de João 4:8",
		"a 1ª de João 4:8",
		"ver 2 Mc 7:9",
	])("%s", (text) => {
		expect(links(text)).toEqual([]);
	});

	it.each([
		["já no capítulo passado (3:8)", ["3:8 => Mt 3:8"]],
		["segundo João 3:16", ["João 3:16 => Jo 3:16"]],
		["Mt 5:3ss e vv. 7s", ["Mt 5:3ss => Mt 5:3", "vv. 7s => Mt 5:7"]],
		["Cantares de Salomão 2:4", ["Cantares de Salomão 2:4 => Ct 2:4"]],
		[
			"Lamentações de Jeremias 3:22",
			["Lamentações de Jeremias 3:22 => Lm 3:22"],
		],
		["Atos dos Apóstolos 2:1", ["Atos dos Apóstolos 2:1 => At 2:1"]],
		["Apocalipse de João 3:20", ["Apocalipse de João 3:20 => Ap 3:20"]],
	])("%s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});

	it("does not read Moses' own story into Genesis", () => {
		const text = "como Eliezer (24:12) e Moisés (3:1)";
		expect(links(text, { abbrev: "gn", chapter: 33 })).toEqual([
			"24:12 => Gn 24:12",
		]);
		expect(
			links("ditado a Moisés (32:46)", { abbrev: "dt", chapter: 4 }),
		).toEqual(["32:46 => Dt 32:46"]);
	});
});

describe("findBibleReferences: a letter of John is not the gospel", () => {
	it.each([
		"Guarde I João 3:2",
		"Guarde I Jo 5:3",
		"Guarde II João 5",
		"Guarde III João 9",
		"Guarde 1.ª João 2:1",
		"Guarde 1a João 2:1",
		"Guarde 1-João 2:1",
		"Guarde 1.João 2:1",
		"Guarde primeira João 2:1",
		"a segunda carta do apóstolo João 2:1",
		"a epístola de São João 2:1",
		"uma carta de João 2:1",
		// the same name met on the way to a marker or a bare number
		"o capítulo 2 da carta de João",
		"o v. 9 de I João",
		"o v. 9 da primeira carta de João",
		"Na primeira carta de João, capítulo 2, há consolo",
		"Em I João, cap. 2",
	])("%s", (text) => {
		expect(links(text)).toEqual([]);
	});

	it("also when the comment's own book is too short for the number", () => {
		expect(
			links("a primeira epístola de João (5:2)", { abbrev: "rt", chapter: 1 }),
		).toEqual([]);
	});

	it.each([
		[
			"Mt 6:1-3. João 3:2 completa",
			["Mt 6:1-3 => Mt 6:1-3", "João 3:2 => Jo 3:2"],
		],
		["o v. 2 de João 3", ["v. 2 => Jo 3:2", "João 3 => Jo 3"]],
		["no evangelho de João 3:2", ["João 3:2 => Jo 3:2"]],
	])("keeps the gospel: %s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});
});

describe("findBibleReferences: a book named before 'nos capítulos'", () => {
	it.each([
		[
			"Em Daniel, nos capítulos 2 e 7, há sonhos",
			["capítulos 2 => Dn 2", "7 => Dn 7"],
		],
		["Em Romanos, os capítulos 9 e 10", ["capítulos 9 => Rm 9", "10 => Rm 10"]],
		// a person or a book, followed by "os": both readings exist
		["Ouvindo Daniel, os capítulos 2 e 7 clareiam", []],
	])("%s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});
});

describe("findBibleReferences: a number that belongs to a book we cannot name", () => {
	it.each([
		"o cap. 3 da primeira carta de Pedro",
		"o capítulo 15 da primeira carta aos Coríntios",
		"o capítulo 9 da profecia de Daniel",
		"o capítulo 2 da segunda epístola aos Tessalonicenses",
		"o cap. 6 do livro do profeta Daniel",
		"o capítulo 4 da sua segunda carta",
		"o capítulo 4 do mesmo livro",
		"o capítulo 3 da primeira João",
		"o cap. 3 de I Pedro",
		"o v. 2 da primeira carta aos Coríntios",
		"o verso 3 da profecia de Daniel",
		"o v. 9 do capítulo 2 da profecia de Daniel",
	])("%s", (text) => {
		expect(links(text)).toEqual([]);
	});

	it.each([
		["o capítulo 6 deste livro", ["capítulo 6 => Mt 6"]],
		["o v. 4 da primeira parte", ["v. 4 => Mt 5:4"]],
		// numbered, but not one of the books that come in numbers
		["o v. 4 da primeira Páscoa", ["v. 4 => Mt 5:4"]],
	])("still means this book: %s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});
});

describe("findBibleReferences: a people, not the letter written to them", () => {
	it.each([
		["Moisés explicou aos hebreus (12:3) o rito", "ex"],
		["Os soldados romanos (15:2) zombaram", "mc"],
		["Eram costumes romanos, cap. 3", "mc"],
		["Deus entregou aos hebreus 10 palavras", "ex"],
	])("%s", (text, abbrev) => {
		expect(links(text, { abbrev, chapter: 12 })).toEqual([]);
	});

	it.each([
		["a carta aos hebreus (11:6)", ["11:6 => Hb 11:6"]],
		["a carta aos hebreus 11", ["hebreus 11 => Hb 11"]],
		["como lemos em romanos (8:2)", ["8:2 => Rm 8:2"]],
		["veja romanos 8:2", ["romanos 8:2 => Rm 8:2"]],
	])("is still the letter: %s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});
});

describe("findBibleReferences: chapter and verse typed with a comma and a space", () => {
	it.each([
		["Veja Jo 3, 17", ["Jo 3 => Jo 3"]],
		["Veja Mt 6 , 14", ["Mt 6 => Mt 6"]],
		["Veja Mt 6, 9-13", ["Mt 6 => Mt 6"]],
		["Veja Mt 6, 7-12", ["Mt 6 => Mt 6"]],
		["(Gn 12, 20)", ["Gn 12 => Gn 12"]],
		["(Lv 4, 5)", ["Lv 4 => Lv 4", "5 => Lv 5"]],
		["os caps 3, 9 mostram", ["caps 3 => Mt 3", "9 => Mt 9"]],
	])("%s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});
});

describe("findBibleReferences: chapters and pages of other works", () => {
	it.each([
		"Patriarcas e Profetas, cap. 9",
		"Patriarcas e Profetas (cap. 9)",
		"“Profetas e Reis”, capítulo 4",
		"Resumo (DTN, cap. 7)",
		"Resumo (TS, 2:14)",
		"Resumo (PP, 3:9)",
		"Veja O Grande Conflito, 2:14",
		"Fora do cânon, Baruc 3:9",
	])("%s", (text) => {
		expect(links(text)).toEqual([]);
	});

	it("only when the title stands right before the number", () => {
		expect(links("Patriarcas e Profetas comenta o cap. 9")).toEqual([
			"cap. 9 => Mt 9",
		]);
	});
});

describe("findBibleReferences: ', o verso' right after a chapter", () => {
	it.each([
		[
			"Isaías 53, o verso 5 anuncia",
			["Isaías 53 => Is 53", "verso 5 => Is 53:5"],
		],
		[
			"Leia Gn 12 (os versos 2 e 3)",
			["Gn 12 => Gn 12", "versos 2 => Gn 12:2", "3 => Gn 12:3"],
		],
	])("%s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});
});

describe("findBibleReferences: Jó and Jo", () => {
	it.each([
		["Jó 1:6", "Jó 1:6"],
		["JÓ 1:6", "Jó 1:6"],
		["Jó 1:6", "Jó 1:6"],
		["Job 1:6", "Jó 1:6"],
		["Jo 1:6", "Jo 1:6"],
		["João 1:6", "Jo 1:6"],
		["1Jo 1:6", "1Jo 1:6"],
	])("%s", (text, label) => {
		expect(findBibleReferences(text, null).map(referenceLabel)).toEqual([
			label,
		]);
	});
});

describe("findBibleReferences: shape of the result", () => {
	it("without a context only links what names its book", () => {
		const text = "v. 3, 5:17 e cap. 2; já Mt 7:2 e o capítulo 18 de Gênesis";
		expect(links(text, null)).toEqual([
			"Mt 7:2 => Mt 7:2",
			"capítulo 18 de Gênesis => Gn 18",
		]);
	});

	it("returns offsets into the original string and only the fields that apply", () => {
		expect(findBibleReferences("🙂 Lc 9:51-10:2 e Mt 5-7", null)).toEqual([
			{
				start: 3,
				end: 15,
				abbrev: "lc",
				chapter: 9,
				verse: 51,
				verseEnd: 2,
				chapterEnd: 10,
			},
			{ start: 18, end: 24, abbrev: "mt", chapter: 5, chapterEnd: 7 },
		]);
	});

	it("returns nothing for an empty text", () => {
		expect(findBibleReferences("", MT5)).toEqual([]);
	});
});

describe("findBibleReferences: where a word starts", () => {
	it.each([
		// a digit glued to a book is its ordinal, and there is no "2 Mateus"
		["ver 2Mt 3:4", []],
		["ver 2 Mt 3:4", ["Mt 3:4 => Mt 3:4"]],
		// the end of a longer word or number is not a book
		["xMt 7", []],
		["41Co 5", []],
		["41 Co 5", []],
		// "nos Hebreus" are the people, "Hebreus" alone is the letter
		["entre nos Hebreus (11:1)", ["11:1 => Mt 11:1"]],
		["entre Hebreus (11:1)", ["11:1 => Hb 11:1"]],
		// a title's initials only count on their own
		["APP, cap. 3", ["cap. 3 => Mt 3"]],
		["PP, cap. 3", []],
	])("%s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});
});

describe("findBibleReferences: a long title before the number", () => {
	it.each([
		["Apocalipse de João, cap. 3", ["cap. 3 => Ap 3"]],
		["Lamentações de Jeremias, cap. 3", ["cap. 3 => Lm 3"]],
		["Atos dos Apóstolos, cap. 12", ["cap. 12 => At 12"]],
		["Cantares de Salomão, cap. 2", ["cap. 2 => Ct 2"]],
		["Apocalipse de João cap. 3", ["cap. 3 => Ap 3"]],
		["Atos dos Apóstolos (2:1)", ["2:1 => At 2:1"]],
		["Cantares de Salomão (2:4)", ["2:4 => Ct 2:4"]],
		["No Apocalipse de São João, no capítulo 3", ["capítulo 3 => Ap 3"]],
		["Lamentações do profeta Jeremias, cap. 3", ["cap. 3 => Lm 3"]],
		["Apocalipse de S. João 3:20", ["Apocalipse de S. João 3:20 => Ap 3:20"]],
		["apocalipse de joão 3:20", ["apocalipse de joão 3:20 => Ap 3:20"]],
	])("%s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});

	it("is about the man when the book has no such chapter", () => {
		const text = "as lamentações de Jeremias (20:7)";
		expect(links(text, { abbrev: "jr", chapter: 1 })).toEqual([
			"20:7 => Jr 20:7",
		]);
	});

	// In lower case these are also ordinary words, so neither reading is safe.
	it.each([
		["os mil e cinco cânticos de Salomão (4:32)", "1rs"],
		["os cantares de Salomão, no cap. 4", "1rs"],
		["as lamentações de Jeremias (4:19)", "jr"],
	])("does not guess: %s", (text, abbrev) => {
		expect(links(text, { abbrev, chapter: 1 })).toEqual([]);
	});
});

describe("findBibleReferences: a name that is not one book we can link", () => {
	it.each([
		// numbered books without a number we read
		"I Pedro, cap. 2",
		"II Coríntios, cap. 5",
		"primeira de Pedro, cap. 2",
		"I Pedro (2:9)",
		"Coríntios, cap. 13",
		"a carta aos Coríntios (13:4)",
		"Em Samuel, no capítulo 3",
		// outside this canon
		"Baruc, capítulo 3",
		"Baruc (3:9)",
		"Eclesiástico, cap. 3",
		"1Mc, cap. 7",
		"1 Macabeus (7:2)",
	])("%s", (text) => {
		expect(links(text)).toEqual([]);
	});

	it.each([
		// no book of that name has the chapter: it is about the person
		["Jesus perguntou a Pedro (21:15)", "jo", ["21:15 => Jo 21:15"]],
		["o rolo de Baruque (36:4)", "jr", ["36:4 => Jr 36:4"]],
		// an ordinary word, and the people themselves
		["pela sabedoria (3:13)", "pv", ["3:13 => Pv 3:13"]],
		["a queixa dos coríntios (6:1)", "1co", ["6:1 => 1Co 6:1"]],
	])("keeps %s", (text, abbrev, expected) => {
		expect(links(text, { abbrev, chapter: 1 })).toEqual(expected);
	});
});

describe("findBibleReferences: a book named with a plural article", () => {
	it.each([
		[
			"Essa confiança aparece nos Salmos (23:1), sobre o pastor.",
			"mt",
			["23:1 => Sl 23:1"],
		],
		[
			"A pregação registrada nos Atos (2:38) mostra isso.",
			"mt",
			["2:38 => At 2:38"],
		],
		[
			"A mesma história está no livro dos Juízes (6:12).",
			"gn",
			["6:12 => Jz 6:12"],
		],
		["Veja o Cântico dos Cânticos (2:4).", "lc", ["2:4 => Ct 2:4"]],
		// a numbered book whose number we do not read
		["Está no segundo livro dos Reis, capítulo 5, com Naamã.", "rm", []],
		["No 1º livro dos Reis (18:21) há um desafio.", "gn", []],
		// in lower case it may be an ordinary word
		["Maria se alegra nos cânticos (1:46).", "lc", []],
	])("%s", (text, abbrev, expected) => {
		expect(links(text, { abbrev, chapter: 1 })).toEqual(expected);
	});
});

describe("findBibleReferences: a verse marker after a book name", () => {
	it.each([
		// a one-chapter book is cited by verse
		["Está em 2 João, v. 6, sobre o amor.", ["v. 6 => 2Jo 1:6"]],
		["Está em Jd, v. 9, essa disputa.", ["v. 9 => Jd 1:9"]],
		// a man's name may be the man
		["Paulo pede por Onésimo em Filemom, v. 10.", []],
		["Judas (v. 9) conta essa disputa.", []],
		["Leia Obadias, versículo 15.", []],
		// some chapter of that book, but which one?
		["Davi repete isso nos Salmos (v. 3).", []],
		["Em I João, v. 3, há esperança.", []],
	])("%s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});

	it.each([
		["Levi é o próprio Mateus (v. 14).", "mc", ["v. 14 => Mc 2:14"]],
		["Aqui os soldados romanos (v. 16) zombam.", "mc", ["v. 16 => Mc 2:16"]],
		["O Salmo (v. 3) insiste nisso.", "sl", ["v. 3 => Sl 2:3"]],
		[
			"Muitos profetas e reis (v. 24) quiseram ver.",
			"lc",
			["v. 24 => Lc 2:24"],
		],
	])("is still this chapter: %s", (text, abbrev, expected) => {
		expect(links(text, { abbrev, chapter: 2 })).toEqual(expected);
	});
});

describe("findBibleReferences: a verse near a chapter cited just before", () => {
	it.each([
		[
			"Em Isaías 57, especialmente no verso 15, Deus habita ali.",
			["Isaías 57 => Is 57"],
		],
		["Leia o Salmo 51. No verso 17 está a resposta.", ["Salmo 51 => Sl 51"]],
		["Salmo 23 - verso 4", ["Salmo 23 => Sl 23", "verso 4 => Sl 23:4"]],
		// the chapter cited is the comment's own
		["Em Mt 5, repare no v. 3.", ["Mt 5 => Mt 5", "v. 3 => Mt 5:3"]],
		// an aside in parentheses, or "ver", goes back to this passage
		[
			"A torre caiu (Gn 11). No verso 9 há outra lição.",
			["Gn 11 => Gn 11", "verso 9 => Mt 5:9"],
		],
		[
			"Lembra o pacto de Js 24, ver v. 8.",
			["Js 24 => Js 24", "v. 8 => Mt 5:8"],
		],
	])("%s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});
});

describe("findBibleReferences: the book written after the number", () => {
	it.each([
		["Leia o capítulo 3 em Isaías.", ["capítulo 3 em Isaías => Is 3"]],
		[
			"Repare no verso 8 em 1 João 4.",
			["verso 8 => 1Jo 4:8", "1 João 4 => 1Jo 4"],
		],
		[
			"Vale ler o capítulo 3 dos Provérbios.",
			["capítulo 3 dos Provérbios => Pv 3"],
		],
		["Compare o v. 3 dos Salmos.", []],
		[
			"Compare o v. 3 dos Provérbios 16.",
			["v. 3 => Pv 16:3", "Provérbios 16 => Pv 16"],
		],
		["O v. 4 de Coríntios fala disso.", []],
		["Paulo repete no capítulo 13 da primeira aos Coríntios.", []],
		["Releia o capítulo 2 da segunda a Timóteo.", []],
		// a place, not Mark
		["Jesus acalma tudo no cap. 4 no Mar da Galileia.", ["cap. 4 => Mt 4"]],
	])("%s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});
});

describe("findBibleReferences: other long titles", () => {
	it.each([
		["O Cântico de Salomão (2:4) fala do amor.", ["2:4 => Ct 2:4"]],
		["Está nos Provérbios de Salomão, cap. 16.", ["cap. 16 => Pv 16"]],
		["A Sabedoria de Salomão (3:1) fala das almas.", []],
		["Diz a Sabedoria de Salomão 3:1 assim.", []],
		[
			"A vitória aparece em Apoc. de João 12:9.",
			["Apoc. de João 12:9 => Ap 12:9"],
		],
		["Conforme Ap. de João 12:9.", ["Ap. de João 12:9 => Ap 12:9"]],
		[
			"Conforme Apocalipse segundo João 3:20.",
			["Apocalipse segundo João 3:20 => Ap 3:20"],
		],
		["Conforme Apocalipse a João 3:20.", ["Apocalipse a João 3:20 => Ap 3:20"]],
		["Veja o Apocalipse segundo João, capítulo 12.", ["capítulo 12 => Ap 12"]],
		["Conforme a Revelação de João 12:9.", []],
	])("%s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});
});

describe("findBibleReferences: an abbreviation we do not list", () => {
	it.each([
		"Como ensina I Cor 13:4, o amor é paciente.",
		"Tudo posso (Fil 4:13).",
		"Estou à porta (Apo 3:20).",
		"Eu sou (Êxo 3:14).",
		"A vinda (Tess 4:16).",
		"A fé (Hebr 11:1).",
		"Pela graça (Efe 2:8).",
		"Há tempo para tudo (Ecl 3:1).",
		"As coisas do alto (Col 3:1).",
	])("%s", (text) => {
		expect(links(text, { abbrev: "gn", chapter: 1 })).toEqual([]);
	});

	it("reads Slm", () => {
		expect(links("O pastor (Slm 23:1).")).toEqual(["Slm 23:1 => Sl 23:1"]);
	});

	it.each([
		"Foi o que ele pregou em atos 2:38.",
		"Jesus diz em marcos 10:45 que veio servir.",
		"A história em juízes 6:12 é boa.",
		"A história em reis 3:5 é boa.",
		"A paciência em job 1:21 impressiona.",
		"O nome em ex 3:14 impressiona.",
		"No livro de Jo 1:21 vemos a paciência dele.",
		"No capítulo 1 do livro de Jo há perdas.",
	])("nor guesses: %s", (text) => {
		expect(links(text)).toEqual([]);
	});
});

describe("findBibleReferences: punctuation between the book and the number", () => {
	const JO3: RefContext = { abbrev: "jo", chapter: 3 };

	it.each([
		"A promessa já estava em Gênesis: 3:15.",
		"A promessa (Gn: 3:15) é antiga.",
		"A promessa (Gênesis) 3:15 é antiga.",
		'A promessa em "Gênesis" 3:15 é antiga.',
		"A promessa já estava em Gênesis - 3:15.",
	])("%s", (text) => {
		expect(links(text, JO3)).toEqual(["3:15 => Gn 3:15"]);
	});

	it.each([
		["Evangelho de João: capítulo 3.", ["capítulo 3 => Jo 3"]],
		["Veja a carta aos Romanos, em seu cap. 8.", ["cap. 8 => Rm 8"]],
		// the book itself, or where this one quotes it?
		["A promessa de Gênesis em 3:15 é antiga.", []],
		["João, em sua primeira carta, capítulo 4, fala do amor.", []],
	])("%s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});
});

describe("findBibleReferences: more ways to write a letter of John", () => {
	it.each([
		"Como diz a 1ª Epístola Universal de João 3:8, é assim.",
		"A 1ª Ep. de João 4:8 resume tudo.",
		"Está escrito em 1 de João 4:8 que Deus é amor.",
		"Guarde 1a. João 4:8",
		"Guarde 1o João 4:8",
		"Guarde I.João 4:8",
		"Nas cartas de João, capítulo 4, lemos isso.",
	])("%s", (text) => {
		expect(links(text, { abbrev: "gn", chapter: 1 })).toEqual([]);
	});
});

describe("findBibleReferences: two books named together", () => {
	it.each([
		"Os relatos de 1 e 2 Reis (3:5) se completam.",
		"Mateus e Lucas, cap. 1, narram o nascimento.",
		"Autor Tal, Daniel e Apocalipse, cap. 12.",
	])("%s", (text) => {
		expect(links(text, { abbrev: "gn", chapter: 1 })).toEqual([]);
	});
});

describe("findBibleReferences: volumes, titles and authors", () => {
	it.each([
		"Comentário Bíblico Adventista, v. 5, pg. 340",
		"(CBASD, v. 5, pg. 340)",
		"Coletânea, v. 5, pgs. 340",
		"(CBASD, v. 5; p. 340)",
		"CBASD v. 5 p. 340",
		"Coletânea, v.1 p. 121",
		"Coletânea, v. 1 (p. 121)",
		"Coletânea, v.1. p. 121",
		"Testemunhos Seletos, v. 2",
		"CBASD, v. 5",
		"Mensagens Escolhidas, v. 1",
		"Patriarcas e profetas, cap. 3.",
		"O desejado de todas as nações, cap. 3",
		"O grande conflito, cap. 2",
		"Parábolas de jesus, cap. 2",
		"Patriarcas e Profetas, Ellen G. White, cap. 3.",
		"O desejado de todas as nações, Ellen G. White, cap. 3.",
		"Patriarcas e Profetas [CPB, 1997], cap. 3",
		"Patriarcas e Profetas, no cap. 3",
		"Patriarcas e Profetas - cap. 3",
		"Ellen G. White, Atos dos Apóstolos, cap. 12.",
		"Recomendo o livro Atos dos Apóstolos, cap. 12, de Ellen G. White",
		"Ellen White, no capítulo 12 de Atos dos Apóstolos, afirma isso",
		"Ellen White, História da Redenção, cap. 5.",
		"O libertador, Ellen White, cap. 3",
		"A Ciência do Bom Viver, cap. 2",
		"Mensagens aos Jovens, cap. 2",
		"(Testemunhos para a Igreja 5:23)",
		"Testemunhos para a Igreja, vol. 5, cap. 23",
		"Josefo, Antiguidades 18:3.",
		"Tácito, Anais 15:44",
		"Agostinho, Confissões 11:14",
		"Didaquê 8:2",
		"Eusébio, História Eclesiástica, 3:39",
		"A Confissão de Westminster, capítulo 21, trata do descanso.",
		"No cap. 4 de “Cristianismo Puro e Simples” há algo parecido.",
		'No cap. 4 de "O Peregrino" há algo parecido.',
		"Na série The Chosen, cap. 4, essa cena aparece.",
		"Na novela Gênesis, capítulo 40, mostraram isso.",
		"No hino 15 da Harpa, v. 3, cantamos isso.",
	])("%s", (text) => {
		expect(links(text)).toEqual([]);
	});

	it.each([
		["Segundo Ellen White, o capítulo 5 é central.", ["capítulo 5 => Mt 5"]],
		["Como diz Ellen White, no v. 3 há consolo.", ["v. 3 => Mt 5:3"]],
	])("still links this passage: %s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});
});

describe("findBibleReferences: numbers that count, tell the time or compare", () => {
	it.each([
		["No v. 3, 4 coisas me chamam a atenção.", ["v. 3 => Mt 5:3"]],
		["Leia o v. 3, 10 talentos é muito.", ["v. 3 => Mt 5:3"]],
		["No cap. 3 e 4 lições podemos tirar.", ["cap. 3 => Mt 3"]],
	])("%s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});

	it.each([
		"O culto de domingo é das 19:30 em diante.",
		"Hoje começa as 19:30",
		"Fica aberto até as 23:59",
		"Chego lá pelas 23:15",
		"Marcado para 7:30 pm",
		"Saímos 19:30 da noite",
		"Estudo da igreja: sábado, 9:15 - Escola Sabatina.",
		"Reunião de oração: 19:30",
		"De 9:15-11:45 teremos estudo",
		"Aos 14:20 do vídeo o pastor explica isso.",
		"Assista a partir de 12:35",
		"Veja o trecho [12:35]",
		"A arca tinha uma proporção de 6:1, ótima para flutuar.",
		"Não existe correspondência 1:1 entre os dias e as eras.",
	])("%s", (text) => {
		expect(links(text)).toEqual([]);
	});
});

describe("findBibleReferences: ordinary prose the rules above must not catch", () => {
	it.each([
		// where Paul quotes them, not the psalm's own chapter
		["Paulo cita os Salmos em seu cap. 3.", "rm", []],
		// the men and their days, not the book
		["Isso foi no tempo dos Juízes (1:1).", "rt", []],
		// "AT" is the Old Testament
		["Compare o cap. 2 no AT.", "mt", ["cap. 2 => Mt 2"]],
		["Como no v. 16 dos romanos que zombavam.", "mc", ["v. 16 => Mc 2:16"]],
		["Aqui começa o grande conflito (v. 15).", "gn", ["v. 15 => Gn 2:15"]],
		[
			"Cristo é o desejado de todas as nações (v. 7).",
			"ag",
			["v. 7 => Ag 2:7"],
		],
		["Paulo, em sua carta (v. 3), agradece.", "fp", ["v. 3 => Fp 2:3"]],
		[
			"A maior revelação de João 3:16 é o amor.",
			"mt",
			["João 3:16 => Jo 3:16"],
		],
		["Releia a partir de 5:17 com calma.", "mt", ["5:17 => Mt 5:17"]],
		["Ele curou num sábado, 4:16 conta.", "lc", ["4:16 => Lc 4:16"]],
	])("%s", (text, abbrev, expected) => {
		expect(links(text, { abbrev, chapter: 2 })).toEqual(expected);
	});
});

describe("findBibleReferences: a book quoted here, or one that holds the chapter?", () => {
	it.each([
		["Paulo cita os Salmos no capítulo 3.", "rm", 3, []],
		["O autor cita os Salmos no capítulo 1.", "hb", 1, []],
		["Paulo cita os Salmos (cap. 3).", "rm", 3, []],
		["Tiago ecoa os Provérbios no cap. 3.", "tg", 4, []],
		// here the plural article is part of the book's own name
		[
			"A história está no livro dos Juízes (cap. 6).",
			"gn",
			1,
			["cap. 6 => Jz 6"],
		],
		[
			"O amor aparece no Cântico dos Cânticos (cap. 2).",
			"gn",
			1,
			["cap. 2 => Ct 2"],
		],
	])("%s", (text, abbrev, chapter, expected) => {
		expect(links(text, { abbrev, chapter })).toEqual(expected);
	});
});

describe("findBibleReferences: a man named after the number", () => {
	it.each([
		[
			"Repare no capítulo 14 em Josué e Calebe a fé.",
			"nm",
			14,
			["capítulo 14 => Nm 14"],
		],
		[
			"Veja no capítulo 1 em Zacarias a dúvida.",
			"lc",
			1,
			["capítulo 1 => Lc 1"],
		],
		[
			"No capítulo 8 em Esdras vemos zelo pela Lei.",
			"ne",
			8,
			["capítulo 8 => Ne 8"],
		],
		[
			"Note no capítulo 3 em João a humildade.",
			"mt",
			3,
			["capítulo 3 => Mt 3"],
		],
		["Veja no v. 18 em Zacarias a dúvida.", "lc", 1, ["v. 18 => Lc 1:18"]],
		["Repare no v. 8 em Pedro a coragem.", "at", 4, ["v. 8 => At 4:8"]],
		[
			"A confissão no v. 16 de Pedro é central.",
			"mt",
			16,
			["v. 16 => Mt 16:16"],
		],
		// another chapter than the comment's: the name may still be the book
		["Leia o capítulo 3 em Isaías e compare.", "mt", 5, []],
		// a number after the name makes it the book
		[
			"Está no v. 16 em João 3.",
			"mt",
			5,
			["v. 16 => Jo 3:16", "João 3 => Jo 3"],
		],
	])("%s", (text, abbrev, chapter, expected) => {
		expect(links(text, { abbrev, chapter })).toEqual(expected);
	});
});

describe("findBibleReferences: a verse of this passage that follows a name", () => {
	it.each([
		["Jesus cita Deuteronômio no v. 4.", "mt", 4, ["v. 4 => Mt 4:4"]],
		["Paulo cita os Salmos no verso 10.", "rm", 3, ["verso 10 => Rm 3:10"]],
		["Jesus cita os Salmos no v. 42.", "mt", 21, ["v. 42 => Mt 21:42"]],
		["Note a reação de Judas no v. 3.", "mt", 27, ["v. 3 => Mt 27:3"]],
		["Enoque (v. 24) andou com Deus.", "gn", 5, ["v. 24 => Gn 5:24"]],
		[
			"A Sabedoria (v. 12) habita com a prudência.",
			"pv",
			8,
			["v. 12 => Pv 8:12"],
		],
		["Este Salmo (v. 2) reaparece depois.", "2sm", 22, ["v. 2 => 2Sm 22:2"]],
		[
			"O Êxodo (v. 3) começa no dia seguinte à Páscoa.",
			"nm",
			33,
			["v. 3 => Nm 33:3"],
		],
		["Aqui está o primeiro evangelho (v. 15).", "gn", 3, ["v. 15 => Gn 3:15"]],
		["Aqui está o primeiro Evangelho (3:15).", "gn", 3, ["3:15 => Gn 3:15"]],
		["Lucas menciona o primeiro livro (v. 1).", "at", 1, ["v. 1 => At 1:1"]],
		[
			"Pedro diz que esta é a segunda carta (v. 1).",
			"2pe",
			3,
			["v. 1 => 2Pe 3:1"],
		],
		["Aqui começa o Grande Conflito (v. 15).", "gn", 3, ["v. 15 => Gn 3:15"]],
		[
			"Cristo é o Desejado de Todas as Nações (v. 7).",
			"ag",
			2,
			["v. 7 => Ag 2:7"],
		],
		[
			"Pedro bebe de Is 53 — o verso 24 mostra isso.",
			"1pe",
			2,
			["Is 53 => Is 53", "verso 24 => 1Pe 2:24"],
		],
	])("%s", (text, abbrev, chapter, expected) => {
		expect(links(text, { abbrev, chapter })).toEqual(expected);
	});
});

describe("findBibleReferences: a verse of another book that follows its name", () => {
	it.each([
		// a comma, or "em" before the name, still ties the marker to it
		["Em 2 João, no v. 6, o amor é andar.", ["v. 6 => 2Jo 1:6"]],
		["Está em Jd no v. 9 a disputa.", ["v. 9 => Jd 1:9"]],
		// a numbered book is never a man or an everyday word
		["Como diz I João, v. 3, há esperança.", []],
		["Como diz 2 Pedro, v. 3, haverá zombadores.", []],
		// a lower-case book needs no "em" to be one
		["Ele pregou sobre atos 2:38 ontem.", []],
		["A frase (sal 23:1) conforta.", []],
	])("%s", (text, expected) => {
		expect(links(text)).toEqual(expected);
	});
});

describe("findBibleReferences: numbers and words that are not a book's ordinal or name", () => {
	it.each([
		[
			"Compare o v. 3 e Romanos (8:1).",
			"mt",
			5,
			["v. 3 => Mt 5:3", "8:1 => Rm 8:1"],
		],
		[
			"Compare Mt 3 e Lucas, cap. 3.",
			"mt",
			5,
			["Mt 3 => Mt 3", "cap. 3 => Lc 3"],
		],
		[
			"Leia os versículos 1 e 2 de João 14.",
			"mt",
			5,
			["versículos 1 => Jo 14:1", "2 => Jo 14:2", "João 14 => Jo 14"],
		],
		["Quem deixa de ser sal 5:13 perde o sabor.", "mt", 5, ["5:13 => Mt 5:13"]],
		["Deus abre o mar 14:21 diante deles.", "ex", 14, ["14:21 => Êx 14:21"]],
		["O pecado alcançou também Judá 17:19.", "2rs", 17, ["17:19 => 2Rs 17:19"]],
		["Enfim o apóstolo chega a Roma 28:16.", "at", 28, ["28:16 => At 28:16"]],
	])("%s", (text, abbrev, chapter, expected) => {
		expect(links(text, { abbrev, chapter })).toEqual(expected);
	});

	// "versículos 1" has its own, older problem with "a": only the book is checked.
	it("reads the gospel after a range of verses", () => {
		expect(links("Compare os versículos 1 a 3 de João 15.")).toContain(
			"João 15 => Jo 15",
		);
	});
});

describe("findBibleReferences: everyday wording the stricter rules must read well", () => {
	it.each([
		// "carta de" and "livro de" make the name a writing, even if it runs on
		["O v. 5 da carta de Pedro é claro sobre isso.", "mt", 16, []],
		[
			"No capítulo 2 no livro de Rute aparece a provisão.",
			"rt",
			1,
			["capítulo 2 no livro de Rute => Rt 2"],
		],
		// Judas the disciple, in his own scenes or past the end of the letter
		["Judas, no v. 25, pergunta se é ele.", "mt", 26, ["v. 25 => Mt 26:25"]],
		["Judas (v. 4) reclama do perfume.", "jo", 12, ["v. 4 => Jo 12:4"]],
		["Judas (v. 47) fica de fora desta vez.", "mt", 5, ["v. 47 => Mt 5:47"]],
		// the abbreviation is the letter, never the man
		[
			"A disputa aparece em outra carta, Jd (v. 9).",
			"mt",
			26,
			["v. 9 => Jd 1:9"],
		],
		// "Ex:" is short for "exemplo"
		[
			"Deus busca o homem. Ex: no capítulo 3 ele chama Adão.",
			"gn",
			3,
			["capítulo 3 => Gn 3"],
		],
		["Deus faz uma pergunta (Ex: 3:9).", "gn", 3, ["3:9 => Gn 3:9"]],
		// a man named in mid-sentence, or the book he gave his name to?
		["Jesus é batizado por João — capítulo 3 é marcante.", "mt", 3, []],
		["Jesus chama Tiago — capítulo 5.", "lc", 5, []],
		["Veja Daniel - capítulo 3.", "mt", 3, ["capítulo 3 => Dn 3"]],
		// a book written after the number wins over the author named before it
		[
			"Como explica Ellen White, no capítulo 3 de Gênesis a queda começa.",
			"mt",
			5,
			["capítulo 3 de Gênesis => Gn 3"],
		],
		// titles that are also ordinary phrases
		[
			"Parábolas de Jesus no capítulo 13: o semeador e o joio.",
			"mt",
			13,
			["capítulo 13 => Mt 13"],
		],
		[
			"Aqui vemos o Grande Conflito no capítulo 12.",
			"ap",
			12,
			["capítulo 12 => Ap 12"],
		],
		["Em Parábolas de Jesus, no cap. 2, há um bom resumo.", "mt", 13, []],
		// a new paragraph is not tied to the chapter cited before it
		[
			"Tudo isso cumpre o Salmo 22.\n\nNo v. 46 Jesus clama.",
			"mt",
			27,
			["Salmo 22 => Sl 22", "v. 46 => Mt 27:46"],
		],
		// the comment's own numbered book, named without its number
		[
			"Paulo ensina em Coríntios (v. 4) que o amor é paciente.",
			"1co",
			13,
			["v. 4 => 1Co 13:4"],
		],
		// after "v.", the 1 is a verse and not the ordinal of "1 e 2"
		[
			"Compare o v. 1 e 2Co (5:17).",
			"rm",
			8,
			["v. 1 => Rm 8:1", "5:17 => 2Co 5:17"],
		],
		// songs and laments, not the books
		[
			"No capítulo 5 em cânticos de louvor eles se alegram.",
			"at",
			5,
			["capítulo 5 => At 5"],
		],
		[
			"No capítulo 3 em lamentações o povo chora.",
			"ed",
			3,
			["capítulo 3 => Ed 3"],
		],
		// the psalm of that number, or this passage, where it is quoted?
		[
			"Paulo cita os Salmos (3:10-18) para mostrar a culpa de todos.",
			"rm",
			3,
			[],
		],
		["Jesus cita os Salmos (21:42) contra os líderes.", "mt", 21, []],
		// the Old Testament and the sea
		["Como no AT (v. 5), tudo era sombra.", "hb", 8, ["v. 5 => Hb 8:5"]],
		["No Mar (v. 21) Deus abre o caminho.", "ex", 14, ["v. 21 => Êx 14:21"]],
	])("%s", (text, abbrev, chapter, expected) => {
		expect(links(text, { abbrev, chapter })).toEqual(expected);
	});
});

// Safari and iOS below 16.4 cannot parse a lookbehind: the whole script fails to
// load, and with it every page that shows a comment.
describe("old browsers", () => {
	const SRC = fileURLToPath(new URL("..", import.meta.url));

	it.each(["lib/bible-references.ts", "components/CommentText.tsx"])(
		"%s has no regex lookbehind",
		(file) => {
			expect(readFileSync(join(SRC, file), "utf8")).not.toMatch(/\(\?<[=!]/);
		},
	);
});

describe("referenceContext", () => {
	it.each([
		["Gn 1:1", { abbrev: "gn", chapter: 1 }],
		["GN 1:1", { abbrev: "gn", chapter: 1 }],
		["1co 8:4", { abbrev: "1co", chapter: 8 }],
		["Jó 1:1", { abbrev: "job", chapter: 1 }],
		["Jo 3:1", { abbrev: "jo", chapter: 3 }],
		["Xyz 1:1", null],
		["", null],
	])("%s", (input, expected) => {
		expect(referenceContext(input)).toEqual(expected);
	});
});

describe("referenceHref and referenceLabel", () => {
	const at = { start: 0, end: 0 };

	it("points at the verse inside the chapter page", () => {
		const ref = { ...at, abbrev: "lc", chapter: 10, verse: 13 };
		expect(referenceHref(ref)).toBe("/verses/lc/10#13");
		expect(referenceLabel(ref)).toBe("Lc 10:13");
	});

	it("has no anchor for a whole chapter", () => {
		const ref = { ...at, abbrev: "1co", chapter: 13 };
		expect(referenceHref(ref)).toBe("/verses/1co/13");
		expect(referenceLabel(ref)).toBe("1Co 13");
	});
});
