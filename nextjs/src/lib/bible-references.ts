/**
 * Finds the Bible references written inside a comment, at display time. Pure
 * (no DOM, no database) so server and client produce the same links.
 *
 * Throughout, a wrong link is worse than a missing one.
 */
import { parseBookRef } from "./parse-book-ref";
import { CANONICAL_BOOKS } from "./reading-plan";

export interface RefContext {
	abbrev: string;
	chapter: number;
}

export interface BibleReference {
	/** Offsets into the original string. */
	start: number;
	end: number;
	abbrev: string;
	chapter: number;
	verse?: number;
	verseEnd?: number;
	/** Set when the range runs into a later chapter. */
	chapterEnd?: number;
}

type Target = Omit<BibleReference, "start" | "end">;

// ── Books ────────────────────────────────────────────────────────────────────

// Label first, then other spellings. Matching ignores case and accents.
const SPELLINGS: Record<string, string> = {
	gn: "Gn Gên Gênesis",
	ex: "Êx Êxodo",
	lv: "Lv Lev Levítico",
	nm: "Nm Núm Números",
	dt: "Dt Deut Deuteronômio",
	js: "Js Josué",
	jz: "Jz Juízes",
	rt: "Rt Rute",
	"1sm": "1Sm 1Samuel",
	"2sm": "2Sm 2Samuel",
	"1rs": "1Rs 1Reis",
	"2rs": "2Rs 2Reis",
	"1cr": "1Cr 1Crônicas",
	"2cr": "2Cr 2Crônicas",
	ed: "Ed Esdras",
	ne: "Ne Neemias",
	et: "Et Ester",
	job: "Jó Job",
	sl: "Sl Sal Slm Salmo Salmos",
	pv: "Pv Prov Provérbios",
	ec: "Ec Eclesiastes",
	ct: "Ct Cantares Cânticos",
	is: "Is Isa Isaías",
	jr: "Jr Jer Jeremias",
	lm: "Lm Lamentações",
	ez: "Ez Eze Ezequiel",
	dn: "Dn Dan Daniel",
	os: "Os Oseias",
	jl: "Jl Joel",
	am: "Am Amós",
	ob: "Ob Obadias",
	jn: "Jn Jonas",
	mq: "Mq Miqueias",
	na: "Na Naum",
	hc: "Hc Habacuque",
	sf: "Sf Sofonias",
	ag: "Ag Ageu",
	zc: "Zc Zacarias",
	ml: "Ml Malaquias",
	mt: "Mt Mat Mateus",
	mc: "Mc Mar Marcos",
	lc: "Lc Luc Lucas",
	jo: "Jo João",
	at: "At Atos",
	rm: "Rm Rom Romanos",
	"1co": "1Co 1Coríntios",
	"2co": "2Co 2Coríntios",
	gl: "Gl Gál Gálatas",
	ef: "Ef Efés Efésios",
	fp: "Fp Fl Filipenses",
	cl: "Cl Colossenses",
	"1ts": "1Ts 1Tessalonicenses",
	"2ts": "2Ts 2Tessalonicenses",
	"1tm": "1Tm 1Timóteo",
	"2tm": "2Tm 2Timóteo",
	tt: "Tt Tito",
	fm: "Fm Filemom Filemon",
	hb: "Hb Heb Hebreus",
	tg: "Tg Tiago",
	"1pe": "1Pe 1Pd 1Pedro",
	"2pe": "2Pe 2Pd 2Pedro",
	"1jo": "1Jo 1João",
	"2jo": "2Jo 2João",
	"3jo": "3Jo 3João",
	jd: "Jd Judas",
	ap: "Ap Apoc Apocalipse",
};

// Also Portuguese words: only a capital and a full chapter:verse prove a book.
const NEEDS_VERSE = new Set(["os", "na", "am", "ed", "et"]);
// Too ordinary to be a book in lower case.
const NEEDS_CAPITAL = new Set([
	"is",
	"at",
	"ex",
	"ne",
	"ag",
	"ob",
	"job",
	"sal",
	"mar",
	"atos",
	"numeros",
	"marcos",
	"juizes",
	"reis",
	"cronicas",
	"sabedoria",
]);
// Books named after people: "João (3:2)" may be the man, not the book.
const PEOPLE = new Set([
	"josue",
	"rute",
	"esdras",
	"neemias",
	"ester",
	"job",
	"isaias",
	"jeremias",
	"ezequiel",
	"daniel",
	"oseias",
	"joel",
	"amos",
	"obadias",
	"jonas",
	"miqueias",
	"naum",
	"habacuque",
	"sofonias",
	"ageu",
	"zacarias",
	"malaquias",
	"mateus",
	"marcos",
	"lucas",
	"joao",
	"tiago",
	"judas",
	"tito",
	"filemom",
	"filemon",
	// not linkable without a number, or not in this canon
	"samuel",
	"pedro",
	"timoteo",
	"baruc",
	"baruque",
	"tobias",
	"judite",
	"enoque",
]);
const ONE_CHAPTER_VERSES: Record<string, number> = {
	ob: 21,
	fm: 25,
	"2jo": 13,
	"3jo": 15,
	jd: 25,
};

const fold = (word: string) =>
	word.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const isCapitalised = (word: string) => word[0] !== word[0].toLowerCase();

const BOOK_BY_NAME = new Map<string, string>();
for (const [abbrev, names] of Object.entries(SPELLINGS)) {
	for (const name of names.split(" ")) {
		// "Jó" folds into "Jo" (John), so bookOf handles it by its accent.
		if (name !== "Jó") BOOK_BY_NAME.set(fold(name), abbrev);
	}
}

const CHAPTERS = new Map(
	CANONICAL_BOOKS.map((book) => [book.abbrev, book.chapters]),
);
const chaptersOf = (abbrev: string) => CHAPTERS.get(abbrev) ?? 0;

// Only Psalm 119 goes past 89 verses, which also rules out "volume:page".
const maxVerse = (abbrev: string, chapter: number) =>
	ONE_CHAPTER_VERSES[abbrev] ?? (abbrev === "sl" && chapter === 119 ? 176 : 89);

function bookOf(ordinal: string, word: string): string | undefined {
	if (!ordinal && word.normalize("NFC").toLowerCase() === "jó") return "job";
	return BOOK_BY_NAME.get(ordinal + fold(word));
}

/** Like bookOf, but refuses ordinary words that merely look like a book. */
function writtenBook(
	ordinal: string,
	word: string,
	withVerse: boolean,
): string | undefined {
	const abbrev = bookOf(ordinal, word);
	if (!abbrev || ordinal) return abbrev;
	const key = fold(word);
	if (NEEDS_VERSE.has(key))
		return withVerse && isCapitalised(word) ? abbrev : undefined;
	if (NEEDS_CAPITAL.has(key) && !isCapitalised(word)) return undefined;
	return abbrev;
}

// ── Patterns ─────────────────────────────────────────────────────────────────

// No lookbehind: Safari below 16.4 cannot even parse it. A pattern that must not
// start inside a word matches the character before, as in "(?:^|[^\p{L}])", and
// captures it when the position of what follows matters.

// A word, maybe after a book ordinal: groups are ordinal and word.
const WORD = String.raw`(?:([1-3])[ºª°]?[^\S\n]?)?(\p{L}[\p{L}\p{M}]*)`;
// Where a reference may start: a word, or the chapter of a "chapter:verse".
// Groups: the character before, then WORD's.
const CANDIDATE = String.raw`(^|[^\p{L}\p{M}\d])(?:${WORD}|\d{1,3}(?=:[^\S\n]?\d))`;
const WORD_HERE = new RegExp(WORD, "uy");

const VERSE_MARKER =
	/(?:[Vv][Vv]?\.|vv?(?=[^\S\n]?\d)|[Vv][Ss]\.|[Vv]ers\.|[Vv]ers(?:o|ículo|iculo)s?(?![\p{L}\p{M}]))\s*(?=\d)/uy;
const CHAPTER_MARKER =
	/(?:[Cc]aps?\.|[Cc]aps?(?=[^\S\n]?\d)|[Cc]ap[íi]tulos?(?![\p{L}\p{M}]))\s*(?=\d)/uy;

// Between a book name and its number.
const BOOK_GAP = /\.?\s*(?=\d)/y;
const CHAPTER_VERSE_HERE = /\d{1,3}:/y;

// "5", "5:3", "5:3-12", "5:3-6:4", "12b", "3ss" (and following). Groups:
// number, verse, whole range, range number, range verse.
const ITEM =
	/(\d{1,3})(?::[^\S\n]?(\d{1,3}))?(?:(?:ss|[a-ds])(?![\p{L}\p{M}]))?([^\S\n]?[-–—][^\S\n]?(\d{1,3})(?::(\d{1,3}))?(?:(?:ss|[a-ds])(?![\p{L}\p{M}]))?)?/uy;
// "18h", "2ª", "5.000", "3/4", "18:3:3": the digits belong to something else.
const GLUED = /^(?:[\p{L}\p{M}\d°%]|[./:]\d)/u;
const CLOCK_UNIT = /^[^\S\n]?(?:h|hs|hrs|horas?)(?![\p{L}\p{M}])/u;
const COUNTED =
	/^\s*(?:anos?|dias?|vezes|mil|meses|semanas|horas|pessoas|filhos|homens|moedas|primeiros|ap[óo]stolos|disc[íi]pulos)(?![\p{L}\p{M}])/iu;
// "v. 3, 4 coisas": after the first item, these also count things.
const LATER_COUNTED =
	/^\s*(?:coisas|li[çc][õo]es|talentos|raz[õo]es|motivos|verdades|pontos|aspectos|tipos|passos)(?![\p{L}\p{M}])/iu;
// "1 de 13" numbers a part of a series.
const PART_OF = /^\s+de\s+\d+(?![\d:]|\s*\p{L})/u;
const SEPARATOR = /(?:\s*[,;]\s*(?:e\s+)?|\s+e\s+)(?=\d)/y;
const ENDS_ITEM = /^[^\S\n]*(?:[,;.:)\]!?"”\n]|e\s|$)/u;

// "v.3, p. 47" and "v. 5 (pg. 340)" cite a volume, not a verse.
const PAGE_NEXT =
	/^[^\S\n]*[.,;]?[^\S\n]*\(?p(?:p|gs?|[áa]gs?|[áa]ginas?)?\.?[^\S\n]*\d/iu;
// "o verso 3 do capítulo 8"
const IN_CHAPTER = /^\s+(?:do|no)\s+cap(?:[íi]tulo|\.)?\s*(\d{1,3})(?!\d)/u;
// "de Gênesis", "do evangelho de João", "dos Salmos", "em Isaías". Groups:
// preposition, ordinal, word.
const OF_BOOK = new RegExp(
	String.raw`^\s+(de|do|da|dos|das|em|no|na)\s+(?:(?:[Ll]ivro|[Ee]vangelho|[Cc]arta|[Ee]p[íi]stola|[Pp]rofeta)\s+(?:(?:de|do|aos|a|segundo)\s+)?)?${WORD}`,
	"u",
);
// "o v.7 em Ap 3:20" compares two places; "em João Batista" is the man.
const NOT_ITS_BOOK = /^(?:\s*\d+:|\s+\p{Lu})/u;
// After "no", these are a sea, salt and the Old Testament rather than books.
const NOT_BOOKS_AFTER_IN = new Set(["Mar", "Sal", "AT"]);
// "da profecia de Daniel", "da segunda carta", "de I João": when OF_BOOK finds
// no book, these still say that the number is not the comment's own book's.
const OF_UNNAMED_BOOK = new RegExp(
	String.raw`^\s+d[eoa]\s+(?:` +
		String.raw`(?:(?:su[ao]|seu|mesm[oa])\s+)?(?:[Cc]arta|[Ee]p[íi]stola|[Pp]rofecia)(?![\p{L}\p{M}])` +
		String.raw`|(?:mesm[oa]\s+)?(?:[Ll]ivro|[Ee]vangelho)(?![\p{L}\p{M}])` +
		// numbered: "primeiro livro", "primeira de Pedro", "1.ª João"
		String.raw`|(?:(?:su[ao]|seu|mesm[oa])\s+)?` +
		String.raw`(?:(?:[Pp]rimeir|[Ss]egund|[Tt]erceir)[ao]|I{1,3}[ªº°a]?|[1-3](?:\.?[ªº°]|\.?a)?)` +
		String.raw`(?:[.\-]\s*|\s+)(?:[Cc]arta|[Ee]p[íi]stola|[Ll]ivro|(?:(?:de|aos|a)\s+)?` +
		String.raw`(?:Samuel|Reis|Cr[ôo]nicas|Cor[íi]ntios|Tessalonicenses|Tim[óo]teo|Pedro|Jo[ãa]o` +
		String.raw`|Macabeus|Sm|Rs|Cr|Co|Ts|Tm|Pe|Pd|Jo|Mc)(?![\p{L}\p{M}])))`,
	"u",
);
// A capitalised name that is not a Bible book: the chapter belongs to another work.
const OF_OTHER_WORK =
	/^\s+(?:de|do|da)\s+(?:livro\s+(?:de\s+)?)?["“«']?\p{Lu}/u;
// "capítulo anterior", "próximo capítulo": which one, we do not guess.
const NEIGHBOUR = String.raw`(?:pr[óo]ximo\s+cap[íi]tulo|cap[íi]tulo\s+(?:anterior|seguinte|passado))`;
const NEIGHBOUR_NEXT = new RegExp(
	String.raw`^\s+(?:do|no)\s+${NEIGHBOUR}`,
	"u",
);
const NEIGHBOUR_BEFORE = new RegExp(
	String.raw`${NEIGHBOUR}[^\S\n]*,?[^\S\n]*(?:nos?\s+|os?\s+)?$`,
	"u",
);
const NUMBER_NEXT = /^\s+(\d{1,3})(?![\d:])/u;
// What may stand between a book name and the number it introduces. Groups:
// punctuation (perhaps closing a quote or parenthesis first), article.
const NAME_END = String.raw`[^\S\n]*((?:["”'»)\]][^\S\n]*)?[,(:\-–—]?)[^\S\n]*((?:nos?|os?|em(?:[^\S\n]+seu)?)[^\S\n]+)?$`;
// A book named right before: "Isaías, capítulo 53", "Hebreus (11:1)". Groups:
// the character before, ordinal, word, then NAME_END's.
const BOOK_BEFORE = new RegExp(
	String.raw`(^|[^\p{L}\p{M}\d])${WORD}${NAME_END}`,
	"u",
);
// "em sua primeira carta, capítulo 4": a writing, but not said which one. Not
// "o primeiro evangelho", which is what Gn 3:15 is called.
const UNNAMED_BEFORE = new RegExp(
	String.raw`(?:^|[^\p{L}\p{M}])(?:[Pp]rimeir|[Ss]egund|[Tt]erceir)[ao]\s+` +
		String.raw`(?:[Cc]arta|[Ee]p[íi]stola|[Ll]ivro)${NAME_END}`,
	"u",
);
// "Mateus e Lucas", "1 e 2 Reis". Groups: the first one's ordinal or name.
const AND_BEFORE =
	/(?:^|[^\p{L}\p{M}\d:])(?:([1-3])|(\p{L}[\p{L}\p{M}]*))[^\S\n]+e[^\S\n]+$/u;
// "livro de Jo"
const LIVRO_DE = /[Ll]ivro\s+de\s+$/u;
// "livro dos Juízes", "Cântico dos Cânticos": the plural belongs to the title.
const TITLE_WITH_DOS = /(?:[Ll]ivro|[Cc][âa]ntico)\s+dos\s+$/u;
// After these a name may be a plain plural: "os hebreus", "nos cânticos".
const PLURAL_BEFORE = /(?:^|[^\p{L}\p{M}])(?:os|dos|nos|pelos)[^\S\n]+$/u;
// "em Deuteronômio", "nos Salmos", "I João", "carta aos": the words before
// present the name as a writing that holds what is cited.
const IN_WRITING =
	/(?:^|[^\p{L}\p{M}])(?:[Ee]m|[Nn][oa]s?|I{1,3}|(?:[Cc]arta|[Ee]p[íi]stola|[Ll]ivro)(?:\s+(?:aos|a|de|dos))?)\s+$/u;
// "em Isaías." ends there; "em Josué e Calebe a fé" goes on about the man.
const NAME_CLOSES = /^(?:[^\S\n]*(?:[.,;:!?()\]"”»\n\-–—]|$)|\s*\d)/u;
// Between a chapter reference and a verse marker that belongs to it. A dash ties
// only the bare marker: "— o verso 24 mostra" starts a new clause.
const SAME_CITATION =
	/^[^\S\n]*(?:[-–—][^\S\n]*|[,(:]?[^\S\n]*(?:(?:nos?|os?)[^\S\n]+)?)$/u;
// "Salmo 51. No verso 17", "Isaías 57, especialmente no verso 15": maybe that
// chapter's verse, but too loosely tied to say. A ")" or "ver" breaks the tie.
const LOOSELY_AFTER =
	/^[^\S\n]*[,.;]?[^\S\n]*(?:(?:\p{L}+mente|sobretudo|em[^\S\n]+especial|e)[^\S\n]+)?(?:[Nn]os?|[Oo]s?|[Ee]m)[^\S\n]+$/u;
// "às 15:30", "no minuto 12:30", "?t=1:30", "p.1:2"
const NOT_A_PASSAGE_BEFORE =
	/(?:[àÀ]s[^\S\n]+|\bmin(?:utos?|\.)?[^\S\n]+|[.:,/=])$/u;
// "19:30" is a verse or a time of day: the words around it may say which.
const CLOCK = /^(?:[01]?\d|2[0-3]):[0-5]\d(?!\d)/;
const TIME_BEFORE = /(?:^|[^\p{L}\p{M}])(?:as|das|pelas|aos)[^\S\n]+$/iu;
// These often come before verses too, so they only count with round minutes.
const ROUND_CLOCK = /^\d{1,2}:[0-5][05](?!\d)/;
const MAYBE_TIME_BEFORE =
	/(?:\[|(?:^|[^\p{L}\p{M}])(?:partir\s+d[ea]|(?:domingo|s[áa]bado|feira),?|(?:reuni[ãa]o|culto|ensaio|hor[áa]rio)[^.:\n\d]{0,30}:))[^\S\n]*$/iu;
const TIME_AFTER =
	/^[^\S\n]*(?:[ap]\.?m(?![\p{L}\p{M}])|d[ao]\s+(?:manh[ãa]|tarde|noite|madrugada|v[íi]deo))/iu;
// "9:15-11:45", quarter hour to quarter hour, is a timetable.
const TIMETABLE =
	/^\d{1,2}:(?:15|30|45)[^\S\n]?[-–—][^\S\n]?\d{1,2}:(?:00|15|30|45)(?!\d)/u;
const RATIO_BEFORE =
	/(?:propor[çc][ãa]o|escala|correspond[êe]ncia)(?:\s+de)?\s+$/iu;
// "Moisés (4:2)" in Genesis points to his own story, not to this book.
const MOSES_BEFORE = /Mois[ée]s[^\S\n]*\($/u;
// What stands before "João" when a letter is meant ("I", "1.ª", "primeira de",
// "carta do apóstolo"): the gospel is never written like that.
const OF_AUTHOR = String.raw`(?:\s+d[eo])?(?:\s+ap[óo]stolo)?(?:\s+(?:S\.|S[ãa]o))?`;
const TOKEN_START = String.raw`(?:^|[\s(\["“'])`;
const LETTER_OF_JOHN = new RegExp(
	String.raw`(?:(?:^|[^\p{L}\p{M}])(?:(?:[Cc]artas?|[Ee]p[íi]stolas?|[Ee]p\.)(?:\s+(?:[Uu]niversal|[Gg]eral))?` +
		// "Revelação de João" is the Apocalypse
		String.raw`|Revela[çc][ãa]o(?:\s+(?:segundo|a))?)${OF_AUTHOR}\s+` +
		String.raw`|${TOKEN_START}(?:[Pp]rimeir|[Ss]egund|[Tt]erceir)a${OF_AUTHOR}(?:[^\S\n]*-[^\S\n]*|\s+)` +
		String.raw`|${TOKEN_START}(?:I{1,3}[ªº°a]?|[1-3]\.?[ªº°ao])${OF_AUTHOR}(?:[^\S\n]*[.\-][^\S\n]*|\s+)` +
		// "1.João", "1-João", "1  João"
		String.raw`|${TOKEN_START}[1-3](?:[.\-]|[^\S\n]{2,}))$`,
	"u",
);
// "em 1 de João" is the letter.
const ONE_OF = /[1-3]\s+de\s+$/u;
// In "verso 1 de João" or "versículos 1 e 2 de João" the number is a verse.
const VERSE_LIST_BEFORE =
	/(?:^|[^\p{L}\p{M}])(?:vv?|vs|vers\p{L}*|caps?|cap[íi]tulos?)\.?(?:[\s\d,\-–—]|(?:e|a|ao|at[ée])(?=\s))*$/iu;
// In lower case these usually mean the people ("soldados romanos"), unless the
// words before say that it is the writing.
const PEOPLES = new Set([
	"hebreus",
	"romanos",
	"galatas",
	"efesios",
	"filipenses",
	"colossenses",
]);
// "os hebreus", "dos coríntios": after a plural article, the people.
const PLURAL_PEOPLES = new Set([...PEOPLES, "corintios", "tessalonicenses"]);
const WRITING_BEFORE =
	/(?:^|[^\p{L}\p{M}])(?:[Ee]m|(?:[Cc]arta|[Ee]p[íi]stola|[Ll]ivro)(?:\s+(?:aos|a|de))?)\s+$/u;
const AFTER_ARTICLE =
	/(?:^|[^\p{L}\p{M}])(?:[Oo]s|[Aa]os|[Dd]os|[Nn]os|[Pp]elos)\s+$/u;
const AUTHOR = String.raw`(?:Ellen(?:\s+G(?:\.|ould))?\s+White|EGW)`;
// "Ellen White, História da Redenção, cap. 5": a chapter of the author's book.
const AUTHOR_BEFORE = new RegExp(
	String.raw`${AUTHOR}[^\S\n]*[,:][^\S\n]*(?:["“]?\p{Lu}[^.!?\n,:;()]{0,40},[^\S\n]*)?(?:(?:no|em)\s+)?$`,
	"u",
);
const AUTHOR_NEXT = new RegExp(String.raw`^[^\S\n]*,?\s*de\s+${AUTHOR}`, "u");
// Works cited by chapter or section: "Patriarcas e Profetas, cap. 9".
const OTHER_TITLES = [
	String.raw`Patriarcas\s+e\s+[Pp]rofetas`,
	String.raw`Profetas\s+e\s+[Rr]eis`,
	String.raw`Caminho\s+a\s+[Cc]risto`,
	String.raw`Primeiros\s+[Ee]scritos`,
	String.raw`Mensagens\s+aos\s+[Jj]ovens`,
	String.raw`Ci[êe]ncia\s+do\s+[Bb]om\s+[Vv]iver`,
	String.raw`Hist[óo]ria\s+[Ee]clesi[áa]stica`,
	String.raw`Confiss[ãa]o\s+(?:de\s+[Ff][ée]\s+)?de\s+Westminster`,
	"Antiguidades|Anais|Confiss[õo]es|Didaqu[êe]",
	String.raw`(?:[Ss][ée]rie|[Nn]ovela|[Ff]ilme)(?:\s+["“]?\p{Lu}[\p{L}\p{M}]*["”]?){1,4}`,
	String.raw`(?:^|[^\p{L}\p{M}\d])(?:DTN|PP|PR|GC|CC)`,
];
// These come in volumes or stanzas, so after them even "v. 2" is theirs.
const VOLUME_TITLES = [
	String.raw`Testemunhos\s+(?:[Ss]eletos|para\s+a\s+[Ii]greja)`,
	String.raw`Mensagens\s+[Ee]scolhidas`,
	String.raw`Harpa(?:\s+[Cc]rist[ãa])?|[Hh]ino\s+\d+|[Vv]ol(?:ume|\.)?\s*\d+`,
	String.raw`(?:^|[^\p{L}\p{M}\d])(?:CBASD|TS|ME)`,
];
// Between such a title and the number: punctuation, "[CPB, 1997]", the author.
const rightAfter = (titles: string[]) =>
	new RegExp(
		String.raw`(?:${titles.join("|")})["”']?` +
			String.raw`(?:[^\S\n]*(?:[,:;(\-–—]|\[[^\]\n]*\]|(?:de\s+)?${AUTHOR}|nos?(?![\p{L}\p{M}])))*[^\S\n]*$`,
		"u",
	);
const VOLUME_BEFORE = rightAfter(VOLUME_TITLES);
// Titles that are also ordinary phrases: "vemos o Grande Conflito no cap. 12"
// is this passage's chapter, so a bare "no" ties only after "em" or "no <title>".
const PHRASE_TITLES = [
	// in lower case mid-sentence these are ordinary phrases
	String.raw`(?:Todas\s+as\s+Na[çc][õo]es|(?:Desejado|O\s+desejado)\s+de\s+[Tt]odas\s+as\s+[Nn]a[çc][õo]es)`,
	String.raw`(?:Grande\s+[Cc]onflito|O\s+grande\s+conflito)`,
	String.raw`Par[áa]bolas\s+de\s+[Jj]esus`,
	String.raw`Hist[óo]ria\s+da\s+[Rr]eden[çc][ãa]o`,
].join("|");
const PHRASE_TIED = new RegExp(
	String.raw`(?:${PHRASE_TITLES})["”']?` +
		String.raw`(?:[^\S\n]*(?:[,:;(\-–—]|\[[^\]\n]*\]|(?:de\s+)?${AUTHOR}))*[^\S\n]*$`,
	"u",
);
const PHRASE_CITED = new RegExp(
	String.raw`(?:^|[^\p{L}\p{M}])(?:[Ee]m|[Nn][oa])\s+(?:[Ll]ivro\s+)?["“]?(?:${PHRASE_TITLES})["”']?` +
		String.raw`[^\S\n]*,?[^\S\n]*nos?[^\S\n]+$`,
	"u",
);
const OTHER_WORK_BEFORE = new RegExp(
	[rightAfter([...OTHER_TITLES, ...VOLUME_TITLES]), PHRASE_TIED, PHRASE_CITED]
		.map((pattern) => pattern.source)
		.join("|"),
	"u",
);
// Longer names of a book, so that their last word is not read on its own.
const TITLE_TAILS: Record<string, RegExp> = {
	ct: /\s+de\s+[Ss]alom[ãa]o/uy,
	pv: /\s+de\s+[Ss]alom[ãa]o/uy,
	lm: /\s+(?:de|do\s+profeta)\s+[Jj]eremias/uy,
	at: /\s+dos\s+[Aa]p[óo]stolos/uy,
	ap: /\.?\s+(?:de|do\s+ap[óo]stolo|segundo|a)\s+(?:S(?:\.|[ãa]o)\s*)?[Jj]o[ãa]o/uy,
};
// The same endings, met on the way back from the number.
const TITLE_ENDS = Object.entries(TITLE_TAILS).map(
	([abbrev, tail]) =>
		[abbrev, new RegExp(tail.source + NAME_END, "u")] as const,
);
const LAST_WORD = /\p{L}[\p{L}\p{M}]*$/u;

// What stands right before a bare "c:v" may show that it cites something else.
const WORD_BEFORE =
	/(?:^|[^\p{L}\p{M}\d])([1-3]?)(\p{L}[\p{L}\p{M}]*)(\.?)[^\S\n]*$/u;
// Names that are not one book we can link: numbered books missing their number,
// and writings outside this canon. The value is the most chapters each may have.
const UNLINKABLE = new Map(
	Object.entries({
		samuel: 31,
		reis: 25,
		cronicas: 36,
		corintios: 16,
		tessalonicenses: 5,
		timoteo: 6,
		pedro: 5,
		eclo: 51,
		eclesiastico: 51,
		sabedoria: 19,
		macabeus: 16,
		tobias: 14,
		judite: 16,
		baruc: 6,
		baruque: 6,
		enoque: 108,
	}),
);
// Other works cited as volume:page.
const OTHER_SOURCES = new Set(["testemunhos", "seletos", "escolhidas"]);
const SHORT_WORDS = new Set([
	"Em",
	"No",
	"Na",
	"Já",
	"Se",
	"Só",
	"De",
	"Do",
	"Da",
	"Ou",
]);
const LEAD_INS = new Set(["cf", "ver", "veja", "vide"]);
const MACCABEES = /^ma?c(?:abeus)?$/;
const FULL_NAMES = [...BOOK_BY_NAME.keys(), ...UNLINKABLE.keys()].map((name) =>
	name.replace(/^\d/, ""),
);
// "Judá" and "Roma" start a book's name without abbreviating it.
const NOT_ABBREVIATIONS = new Set(["juda", "roma"]);
// "ser sal 5:13", "abre o mar 14:21" are salt and sea: in lower case these two
// are books only after "em" or "(".
const CITED_SALT_OR_SEA =
	/(?:\(|(?:^|[^\p{L}\p{M}])[Ee]m\s+)(?:sal|mar)\.?[^\S\n]*$/u;

/** "Ecl", "Fil", "Hebr": an abbreviation we do not list still cites a book. */
const startsABookName = (word: string) =>
	word.length >= 3 &&
	!NOT_ABBREVIATIONS.has(word) &&
	FULL_NAMES.some((name) => name !== word && name.startsWith(word));

/** "Josué", "Jó", "Pedro": a book bears his name, so the word may mean the man. */
const isPersonName = (ordinal: string, word: string) =>
	!ordinal && PEOPLE.has(bookOf(ordinal, word) === "job" ? "job" : fold(word));

function matchAt(
	pattern: RegExp,
	text: string,
	position: number,
): RegExpExecArray | null {
	pattern.lastIndex = position;
	return pattern.exec(text);
}

const textBefore = (text: string, position: number, length = 40) =>
	text.slice(Math.max(0, position - length), position);

/** "João" or "Jo" that the words before turn into another book than the gospel. */
function notTheGospel(abbrev: string, word: string, before: string): boolean {
	if (abbrev !== "jo") return false;
	if (LETTER_OF_JOHN.test(before)) return true;
	const one = ONE_OF.exec(before);
	if (one) {
		const lead = before.slice(0, one.index);
		if (/(?:^|[\s(])$/.test(lead) && !VERSE_LIST_BEFORE.test(lead)) return true;
	}
	// "livro de Jo" is Job typed without the accent.
	return fold(word) === "jo" && LIVRO_DE.test(before);
}

const meansPeople = (word: string, before: string) =>
	!isCapitalised(word) &&
	PEOPLES.has(fold(word)) &&
	!WRITING_BEFORE.test(before);

// ── Number lists ─────────────────────────────────────────────────────────────

/** One entry of a list such as "5:3-4, 7 e 9", before the book is known. */
interface Item {
	start: number;
	end: number;
	/** Where the link ends if the range turns out to be impossible. */
	shortEnd: number;
	/** Undefined means the chapter the anchor refers to. */
	chapter?: number;
	verse?: number;
	toChapter?: number;
	toVerse?: number;
}

type Mode = "chapter" | "verse";

function startsNumberedBook(text: string, position: number): boolean {
	const match = matchAt(WORD_HERE, text, position);
	return Boolean(match?.[1] && bookOf(match[1], match[2]));
}

/**
 * Reads the numbers that follow an anchor. `mode` says what a bare number is;
 * `fromBook` marks "Mt 5, 6", where a later chapter needs a clean ending.
 */
// skipcq: JS-R1005 - splitting this parser is a refactor of its own
function readList(
	text: string,
	from: number,
	anchorStart: number,
	mode: Mode,
	fromBook = false,
	chapter?: number,
): Item[] {
	const items: Item[] = [];
	let position = from;
	let start = anchorStart;
	let separator = "";
	let previous = 0;

	for (;;) {
		const match = matchAt(ITEM, text, position);
		if (!match) break;
		const [raw, first, verse, range = "", rangeNumber, rangeVerse] = match;
		const end = position + raw.length;
		const after = text.slice(end, end + 24);
		if (GLUED.test(after)) break;

		const item: Item = { start, end, shortEnd: end - range.length };
		if (verse !== undefined) {
			// "3:00" or "9:30 horas" is a time of day.
			if (verse.startsWith("0") || CLOCK_UNIT.test(after)) break;
			mode = "verse";
			chapter = Number(first);
			item.verse = Number(verse);
		} else {
			const value = Number(first);
			if (COUNTED.test(after) || PART_OF.test(after)) break;
			if (separator) {
				// A later bare number is only trusted when the list counts upwards.
				if (/[;\n]/.test(separator) || value <= previous) break;
				// "Mt 5,7" may mean chapter 5 verse 7.
				if (
					mode === "chapter" &&
					(separator === "," || (fromBook && !ENDS_ITEM.test(after)))
				)
					break;
				// So may "Mt 5, 7": after a book, a comma only continues a run of chapters.
				const run = value === previous + 1 && !range;
				if (mode === "chapter" && fromBook && separator.includes(",") && !run)
					break;
				if (LATER_COUNTED.test(after)) break;
			}
			if (mode === "chapter") chapter = value;
			else item.verse = value;
		}

		item.chapter = chapter;
		if (rangeVerse !== undefined) {
			item.toChapter = Number(rangeNumber);
			item.toVerse = Number(rangeVerse);
		} else if (rangeNumber !== undefined) {
			if (mode === "chapter") item.toChapter = Number(rangeNumber);
			else item.toVerse = Number(rangeNumber);
		}
		items.push(item);

		if (rangeVerse !== undefined) {
			mode = "verse";
			chapter = item.toChapter;
			previous = Number(rangeVerse);
		} else if (mode === "chapter") {
			previous = item.toChapter ?? Number(first);
		} else {
			previous = Math.max(item.verse ?? 0, item.toVerse ?? 0);
		}

		const next = matchAt(SEPARATOR, text, end);
		if (!next || startsNumberedBook(text, end + next[0].length)) break;
		separator = next[0];
		position = end + separator.length;
		start = position;
	}
	return items;
}

/** Checks an item against the book it ended up in. */
function toReference(
	item: Item,
	abbrev: string,
	anchorChapter?: number,
): BibleReference | null {
	const chapter = item.chapter ?? anchorChapter;
	const chapters = chaptersOf(abbrev);
	const exists = (inChapter: number, value: number) =>
		value >= 1 && value <= maxVerse(abbrev, inChapter);
	if (chapter === undefined || chapter < 1 || chapter > chapters) return null;
	const { verse, toChapter, toVerse } = item;
	if (verse !== undefined && !exists(chapter, verse)) return null;

	const ref: BibleReference = {
		start: item.start,
		end: item.end,
		abbrev,
		chapter,
	};
	if (verse !== undefined) ref.verse = verse;
	if (toChapter !== undefined) {
		if (
			toChapter > chapter &&
			toChapter <= chapters &&
			(toVerse === undefined || exists(toChapter, toVerse))
		) {
			ref.chapterEnd = toChapter;
			if (toVerse !== undefined) ref.verseEnd = toVerse;
		} else {
			ref.end = item.shortEnd;
		}
	} else if (toVerse !== undefined) {
		if (verse !== undefined && toVerse > verse && exists(chapter, toVerse))
			ref.verseEnd = toVerse;
		else ref.end = item.shortEnd;
	}
	return ref;
}

// ── Anchors ──────────────────────────────────────────────────────────────────

/** What an anchor produced, and how far it consumed the text. */
interface Hit {
	refs: BibleReference[];
	end: number;
}

function hit(items: Item[], abbrev?: string, anchorChapter?: number): Hit {
	const refs = abbrev
		? items
				.map((item) => toReference(item, abbrev, anchorChapter))
				.filter((ref): ref is BibleReference => ref !== null)
		: [];
	// Rejected numbers are consumed too, so they are not read again as bare ones.
	return { refs, end: items[items.length - 1].end };
}

interface NamedBook {
	/** Undefined: a name is there, but which book it means is not safe to say. */
	abbrev?: string;
	/** The most chapters the name may have: a higher number is not its own. */
	chapters: number;
	punctuation: string;
	/** "no", "nos", "o", "os", "em", "em seu" or empty. */
	article: string;
	person: boolean;
	capital: boolean;
	/** A long title ("Cântico de Salomão"): no punctuation is needed after it. */
	title?: boolean;
	/** A number, "em", "nos" or "livro de" comes before: the name is a writing. */
	inside?: boolean;
	/** After a plural article, so maybe only what is quoted: "cita os Salmos". */
	plural?: boolean;
	/** A man's name before a dash or ":" in mid-sentence: "batizado por João —". */
	aside?: boolean;
	/** The name as written, for one that is not one book we can link. */
	word?: string;
}

// "cânticos de Salomão" and "lamentações de Jeremias" may be the man's own songs
// and complaints: in lower case there is no telling, so there is no link.
const ALSO_ORDINARY_WORDS = new Set(["ct", "pv", "lm"]);

/** "Atos dos Apóstolos, ": the book is Atos, whatever the last word is. */
function titleBefore(before: string): NamedBook | null {
	for (const [abbrev, ending] of TITLE_ENDS) {
		const match = ending.exec(before);
		if (!match) continue;
		const head = LAST_WORD.exec(before.slice(0, match.index))?.[0];
		if (!head) continue;
		const book = fold(head) === "cantico" ? "ct" : writtenBook("", head, false);
		// "Sabedoria de Salomão" is a book, though none of ours.
		const outside = abbrev === "ct" && head === "Sabedoria";
		if (book !== abbrev && !outside) continue;
		const [, punctuation, article = ""] = match;
		const named = {
			chapters: outside ? Infinity : chaptersOf(abbrev),
			punctuation,
			article: article.trim(),
			person: false,
			capital: isCapitalised(head),
			title: true,
		};
		const unsure =
			outside || (ALSO_ORDINARY_WORDS.has(abbrev) && !named.capital);
		return unsure ? named : { ...named, abbrev };
	}
	return null;
}

function unlinkableChapters(ordinal: string, word: string): number | undefined {
	const name = fold(word);
	if (ordinal && MACCABEES.test(name)) return UNLINKABLE.get("macabeus");
	if (NEEDS_CAPITAL.has(name) && !isCapitalised(word)) return undefined;
	return UNLINKABLE.get(name);
}

function followsAnotherBook(before: string, ordinal: string): boolean {
	const match = AND_BEFORE.exec(before);
	if (!match) return false;
	// In "o v. 1 e 2Co" the 1 is a verse.
	const marker =
		/(?:^|[^\p{L}])(?:v|vv|vs|vers|versos?|vers[íi]culos?|caps?|cap[íi]tulos?)\.?[^\S\n]*$/iu;
	if (match[1] && marker.test(before.slice(0, match.index + 1))) return false;
	// "1 e 2 Reis" share the name; in "o v. 3 e Romanos" nothing is shared.
	return match[1]
		? Number(match[1]) < Number(ordinal)
		: Boolean(writtenBook("", match[2], false));
}

function bookBefore(text: string, position: number): NamedBook | null {
	const before = textBefore(text, position);
	const title = titleBefore(before);
	if (title) return title;
	const unnamed = UNNAMED_BEFORE.exec(before);
	if (unnamed) {
		const [, punctuation, article = ""] = unnamed;
		return {
			punctuation,
			article: article.trim(),
			chapters: Infinity,
			person: false,
			capital: true,
		};
	}
	const match = BOOK_BEFORE.exec(before);
	if (!match) return null;
	const [, boundary, ordinal = "", word, punctuation, article = ""] = match;
	// "Ex:" is short for "exemplo".
	if (word === "Ex" && punctuation === ":") return null;
	const start = match.index + boundary.length;
	const plural = PLURAL_BEFORE.test(before.slice(0, start));
	if (plural && PLURAL_PEOPLES.has(fold(word))) return null;

	const abbrev = writtenBook(ordinal, word, false);
	const earlier = textBefore(text, position - before.length + start);
	const written = {
		punctuation,
		article: article.trim(),
		person: isPersonName(ordinal, word),
		capital: isCapitalised(word),
		inside: ordinal !== "" || IN_WRITING.test(earlier),
		plural: plural && !TITLE_WITH_DOS.test(earlier),
		// Not an aside when the name opens the clause, or follows "Veja", "Em" etc.
		aside:
			isPersonName(ordinal, word) &&
			/[:\-–—)\]]/u.test(punctuation) &&
			!/(?:^|[.!?;\n("“]|(?:^|[^\p{L}])(?:[Vv]eja|[Vv]er|[Ee]m|[Ll]eia|[Cc]f\.?|[Cc]ompare|(?:[Ll]ivro|[Ee]vangelho|[Cc]arta|[Ee]p[íi]stola|[Pp]rofeta)(?: (?:de|a|aos|segundo))?))[^\S\n]*$/u.test(
				earlier,
			),
	};
	// "no AT" is the Old Testament and "no Mar" the sea.
	const afterIn = /(?:^|[^\p{L}\p{M}])(?:[Nn]o|[Ee]m)\s+$/u.test(earlier);
	if (!ordinal && afterIn && NOT_BOOKS_AFTER_IN.has(word)) return null;
	if (!abbrev) {
		const chapters = unlinkableChapters(ordinal, word);
		return chapters ? { ...written, chapters, word } : null;
	}
	if (notTheGospel(abbrev, word, earlier))
		return { ...written, chapters: Infinity, person: false };
	if (meansPeople(word, earlier)) return { ...written, chapters: Infinity };
	const chapters = chaptersOf(abbrev);
	// "nos cânticos" may be any songs, "no tempo dos Juízes" is about the men,
	// and of two books neither is the one.
	const ordinary =
		plural &&
		(!written.capital || (abbrev === "jz" && !TITLE_WITH_DOS.test(earlier)));
	if (ordinary || followsAnotherBook(earlier, ordinal))
		return { ...written, chapters };
	return { ...written, abbrev, chapters };
}

/**
 * Picks between the book named just before and the comment's own. `doubtful`
 * says the name may not be what introduces the number: then, when both readings
 * exist, there is no link.
 */
function chooseBook(
	named: NamedBook,
	context: RefContext | null,
	chapter: number,
	doubtful: boolean,
): string | undefined {
	// "Pedro (21:15)": no letter goes that far, so the man is meant.
	if (chapter > named.chapters) return context?.abbrev;
	if (!named.abbrev) return undefined;
	const bothFit =
		context !== null &&
		context.abbrev !== named.abbrev &&
		chapter <= chaptersOf(context.abbrev);
	return doubtful && bothFit ? undefined : named.abbrev;
}

function citesSomethingElse(before: string): boolean {
	const match = WORD_BEFORE.exec(before);
	if (!match) return false;
	const [, ordinal, word, dot] = match;
	const name = fold(word);
	if (word === "sal" || word === "mar") return CITED_SALT_OR_SEA.test(before);
	// "em atos 2:38", "em reis 3:5": a book in lower case, or without its number.
	if (NEEDS_CAPITAL.has(name) || UNLINKABLE.has(name)) return true;
	if (!isCapitalised(word) || LEAD_INS.has(name)) return false;
	if (ordinal) return true;
	if (word.length === 2) return !SHORT_WORDS.has(word);
	if (word.length > 1 && word === word.toUpperCase()) return true;
	if (OTHER_SOURCES.has(name) || startsABookName(name)) return true;
	return dot === "." && word.length <= 5;
}

/** "Mt 5:7", "Gn 12", "Jd 14". */
function readBook(
	text: string,
	start: number,
	ordinal: string,
	word: string,
	wordEnd: number,
): Hit | null {
	const abbrev = bookOf(ordinal, word);
	// "1Mc" is Maccabees, not Mark: swallow its numbers.
	const maccabees = Boolean(ordinal) && MACCABEES.test(fold(word));
	if (!abbrev && !maccabees) return null;
	const tail = abbrev && TITLE_TAILS[abbrev];
	const nameEnd =
		wordEnd + ((tail && matchAt(tail, text, wordEnd)?.[0].length) || 0);
	const gap = matchAt(BOOK_GAP, text, nameEnd);
	if (!gap) return null;
	const from = nameEnd + gap[0].length;
	if (gap[0].includes("\n") && !matchAt(CHAPTER_VERSE_HERE, text, from))
		return null;

	const oneChapter = abbrev !== undefined && chaptersOf(abbrev) === 1;
	const items = readList(
		text,
		from,
		start,
		oneChapter ? "verse" : "chapter",
		true,
		oneChapter ? 1 : undefined,
	);
	if (items.length === 0) return null;
	if (!abbrev) return hit(items);
	if (!writtenBook(ordinal, word, items[0].verse !== undefined)) return null;
	const before = textBefore(text, start);
	// "aos hebreus 10 palavras": without a verse, that is about the people.
	const people =
		items[0].verse === undefined &&
		AFTER_ARTICLE.test(before) &&
		meansPeople(word, before);
	return hit(
		items,
		people || notTheGospel(abbrev, word, before) ? undefined : abbrev,
	);
}

/** The book written after a number ("de Gênesis"), or one we cannot name. */
function bookAfter(after: string) {
	const match = OF_BOOK.exec(after);
	const [whole = "", preposition = "", ordinal = "", word = ""] = match ?? [];
	const inside =
		preposition === "em" || preposition === "no" || preposition === "na";
	const lead = whole.slice(0, whole.length - word.length);
	const rest = after.slice(whole.length);
	const notABook =
		inside &&
		(NOT_BOOKS_AFTER_IN.has(word) ||
			NOT_ITS_BOOK.test(rest) ||
			// "em cânticos de louvor", "em lamentações"
			(preposition === "em" &&
				!isCapitalised(word) &&
				ALSO_ORDINARY_WORDS.has(bookOf(ordinal, word) ?? "")));
	// "em Josué e Calebe a fé", "no v. 16 de Pedro é central": a name that runs on
	// into the sentence is the man's. "de Isaías" and "carta de Pedro" are not.
	const man =
		!notABook &&
		!/(?:[Ll]ivro|[Ee]vangelho|[Cc]arta|[Ee]p[íi]stola)\s/.test(lead) &&
		isPersonName(ordinal, word) &&
		(inside || !bookOf(ordinal, word)) &&
		!NAME_CLOSES.test(rest);
	// "dos romanos" in lower case are the people.
	if (notABook || man || (preposition === "dos" && meansPeople(word, lead))) {
		return { book: undefined, elsewhere: false, length: 0, man };
	}
	let book = match ? writtenBook(ordinal, word, false) : undefined;
	if (book && notTheGospel(book, word, lead)) book = undefined;
	const elsewhere =
		!book &&
		(OF_UNNAMED_BOOK.test(after) ||
			(match !== null && unlinkableChapters(ordinal, word) !== undefined));
	return { book, elsewhere, length: whole.length, man };
}

/** "v. 2", "versos 4-9": the chapter comes from what surrounds the marker. */
// skipcq: JS-R1005 - splitting this parser is a refactor of its own
function readVerses(
	text: string,
	start: number,
	from: number,
	context: RefContext | null,
	previous: BibleReference | undefined,
): Hit | null {
	const items = readList(text, from, start, "verse");
	if (items.length === 0) return null;
	const end = items[items.length - 1].end;
	let after = text.slice(end, end + 60);
	const before = textBefore(text, start, 80);
	if (PAGE_NEXT.test(after) || NEIGHBOUR_NEXT.test(after)) return hit(items);
	if (NEIGHBOUR_BEFORE.test(before) || VOLUME_BEFORE.test(before))
		return hit(items);

	const inChapter = IN_CHAPTER.exec(after);
	if (inChapter) after = after.slice(inChapter[0].length);
	const { book, elsewhere, length } = bookAfter(after);

	if (elsewhere) return hit(items);
	if (inChapter)
		return hit(items, book ?? context?.abbrev, Number(inChapter[1]));
	if (book) {
		const number = NUMBER_NEXT.exec(after.slice(length));
		if (number) return hit(items, book, Number(number[1]));
		// "o verso 2 de Ageu" from elsewhere: which chapter is anyone's guess.
		return hit(
			items,
			book === context?.abbrev ? book : undefined,
			context?.chapter,
		);
	}
	if (previous && previous.verse === undefined) {
		const between = text.slice(previous.end, start);
		// "Mateus 6, verso 9"
		if (previous.chapterEnd === undefined && SAME_CITATION.test(between)) {
			return hit(items, previous.abbrev, previous.chapter);
		}
		const other =
			previous.abbrev !== context?.abbrev ||
			previous.chapter !== context.chapter;
		if (other && LOOSELY_AFTER.test(between)) return hit(items);
	}
	const named = bookBefore(text, start);
	// "cita os Salmos no v. 42", "a reação de Judas no v. 3": the name is only
	// mentioned, and the verse is this passage's.
	const mentioned = named?.article && !named.punctuation && !named.inside;
	if (named && !mentioned && named.abbrev !== context?.abbrev) {
		// "2 João, v. 6": one chapter, so the verse is enough, unless it is a man's name.
		if (chaptersOf(named.abbrev ?? "") === 1) {
			// Judas the disciple: in his own scenes, or past the end of the letter.
			const theMan =
				named.abbrev === "jd" &&
				named.person &&
				!named.inside &&
				((items[0].verse ?? 0) > maxVerse("jd", 1) ||
					/^(?:mt (?:10|26|27)|mc (?:3|14)|lc (?:6|22)|jo (?:6|12|13|14|18)|at 1)$/.test(
						`${context?.abbrev} ${context?.chapter}`,
					));
			if (theMan) return hit(items, context?.abbrev, context?.chapter);
			return hit(items, named.person ? undefined : named.abbrev, 1);
		}
		// "em Coríntios" in a comment on 1Co means that very letter.
		const own =
			context &&
			/^[1-3]/.test(context.abbrev) &&
			bookOf(context.abbrev[0], named.word ?? "") === context.abbrev;
		// "nos Salmos (v. 3)": which chapter? Without "em" or a long title, as in
		// "O Êxodo (v. 3)", it is this passage's verse. "Mateus" may be the man.
		if (
			!own &&
			named.capital &&
			!named.person &&
			(named.inside || named.title)
		) {
			return hit(items);
		}
	}
	return hit(items, context?.abbrev, context?.chapter);
}

/** "capítulo 9", "cap 3 e 5", "cap. 2 de Rute". */
// skipcq: JS-R1005 - splitting this parser is a refactor of its own
function readChapters(
	text: string,
	start: number,
	from: number,
	context: RefContext | null,
	namedChapters: Map<number, string>,
): Hit | null {
	const items = readList(text, from, start, "chapter");
	if (items.length === 0) return null;
	const last = items[items.length - 1];
	const after = text.slice(last.end, last.end + 60);
	const before = textBefore(text, start, 80);
	if (PAGE_NEXT.test(after) || AUTHOR_NEXT.test(after)) {
		return hit(items);
	}

	const chapter = items[0].chapter ?? 0;
	const remember = (abbrev: string | undefined) => {
		if (abbrev)
			for (const item of items) namedChapters.set(item.chapter ?? 0, abbrev);
	};

	const { book, elsewhere, length, man } = bookAfter(after);
	// The book written wins over an author named before, except that "Atos dos
	// Apóstolos" is also the title of one of her own books.
	if (
		book &&
		!(AUTHOR_BEFORE.test(before) && /^\s+de\s+Atos\s+dos\s+Ap/.test(after))
	) {
		remember(book);
		// A single chapter takes the book name into its link.
		if (items.length === 1) {
			last.end += length;
			last.shortEnd = last.end;
		}
		return hit(items, book);
	}
	if (AUTHOR_BEFORE.test(before)) return hit(items);
	// "capítulo 3 em Isaías e..." from another chapter: the man, or after all the book?
	const unsure = man && chapter !== context?.chapter;
	if (
		unsure ||
		elsewhere ||
		OF_OTHER_WORK.test(after) ||
		OTHER_WORK_BEFORE.test(before)
	) {
		return hit(items);
	}
	if (context?.abbrev === "gn" && MOSES_BEFORE.test(before)) return hit(items);

	const named = bookBefore(text, start);
	if (named) {
		const loose =
			named.punctuation.endsWith("(") ||
			(named.punctuation === "" && named.article !== "") ||
			// "Ouvindo Daniel, os capítulos" may be about the man.
			named.article.startsWith("o");
		// "os Salmos em seu cap. 3", "cita os Provérbios no cap. 3": that book's
		// chapter, or where this one quotes it?
		const cited =
			(named.punctuation === "" && named.article.startsWith("em")) ||
			(named.plural && loose);
		const doubtful = cited || (loose && named.person) || Boolean(named.aside);
		const abbrev = chooseBook(named, context, chapter, doubtful);
		if (abbrev === named.abbrev) remember(abbrev);
		return hit(items, abbrev);
	}
	// "cap. 9 de Daniel ... no cap. 9" keeps meaning Daniel.
	return hit(items, namedChapters.get(chapter) ?? context?.abbrev);
}

/** "às 19:30", "proporção de 6:1": two numbers that are not a passage. */
function isTimeOrRatio(
	text: string,
	start: number,
	end: number,
	before: string,
): boolean {
	if (RATIO_BEFORE.test(before)) return true;
	const written = text.slice(start);
	if (!CLOCK.test(written)) return false;
	if (ROUND_CLOCK.test(written) && MAYBE_TIME_BEFORE.test(before)) return true;
	return (
		TIME_BEFORE.test(before) ||
		TIME_AFTER.test(text.slice(end, end + 24)) ||
		TIMETABLE.test(written)
	);
}

/** A "28:19" with no book or marker of its own. */
function readBare(
	text: string,
	start: number,
	context: RefContext | null,
): Hit | null {
	const before = textBefore(text, start, 80);
	if (NOT_A_PASSAGE_BEFORE.test(before)) return null;
	const items = readList(text, start, start, "verse");
	if (items.length === 0 || items[0].verse === undefined) return null;
	if (citesSomethingElse(before) || OTHER_WORK_BEFORE.test(before))
		return hit(items);
	if (isTimeOrRatio(text, start, items[0].end, before)) return hit(items);
	if (context?.abbrev === "gn" && MOSES_BEFORE.test(before)) return hit(items);

	const named = bookBefore(text, start);
	// "Paulo cita os Salmos em 3:10": that psalm, or the place where he cites it?
	const cited = named?.article === "em" && named.abbrev !== undefined;
	if (
		named &&
		(cited || ((named.punctuation || named.title) && !named.article))
	) {
		// "cita os Salmos (3:10)" in chapter 3 may point at this very passage.
		const quoted =
			Boolean(named.plural) &&
			!named.inside &&
			items[0].chapter === context?.chapter;
		const doubtful = cited || named.person || quoted;
		return hit(
			items,
			chooseBook(named, context, items[0].chapter ?? 0, doubtful),
		);
	}
	return hit(items, context?.abbrev);
}

function readMarker(
	text: string,
	start: number,
	context: RefContext | null,
	previous: BibleReference | undefined,
	namedChapters: Map<number, string>,
): Hit | null {
	const verses = matchAt(VERSE_MARKER, text, start);
	if (verses)
		return readVerses(text, start, start + verses[0].length, context, previous);
	const chapters = matchAt(CHAPTER_MARKER, text, start);
	if (!chapters) return null;
	return readChapters(
		text,
		start,
		start + chapters[0].length,
		context,
		namedChapters,
	);
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Sorted, non-overlapping references; every item of a list is its own entry.
 * `context` is the comment's own passage; without it only references that name
 * their book are returned.
 */
export function findBibleReferences(
	text: string,
	context: RefContext | null,
): BibleReference[] {
	const found: BibleReference[] = [];
	const namedChapters = new Map<number, string>();
	const candidate = new RegExp(CANDIDATE, "gu");

	for (let match = candidate.exec(text); match; match = candidate.exec(text)) {
		const [whole, boundary, ordinal = "", word] = match;
		const start = match.index + boundary.length;
		let result: Hit | null;

		if (word === undefined) {
			result = readBare(text, start, context);
		} else {
			const wordEnd = match.index + whole.length;
			const wordStart = wordEnd - word.length;
			result = readBook(text, start, ordinal, word, wordEnd);
			// "2 Mt 3:4": the digit was not a book ordinal after all.
			if (
				!result &&
				ordinal &&
				!bookOf(ordinal, word) &&
				/\s/.test(text.slice(start, wordEnd))
			) {
				result = readBook(text, wordStart, "", word, wordEnd);
			}
			result =
				result ??
				readMarker(
					text,
					wordStart,
					context,
					found[found.length - 1],
					namedChapters,
				);
		}

		if (result) {
			found.push(...result.refs);
			// A reference ends in a letter or digit, so no word starts right there.
			candidate.lastIndex = result.end;
		}
	}
	return found;
}

/** The passage a comment belongs to, from its stored "Gn 1:1" string. */
export function referenceContext(bookReference: string): RefContext | null {
	const parsed = parseBookRef(bookReference);
	if (!parsed || !CHAPTERS.has(parsed.abbrev)) return null;
	return { abbrev: parsed.abbrev, chapter: parsed.chapter };
}

export function referenceHref({ abbrev, chapter, verse }: Target): string {
	return `/verses/${abbrev}/${chapter}${verse ? `#${verse}` : ""}`;
}

export function referenceLabel({
	abbrev,
	chapter,
	verse,
	verseEnd,
	chapterEnd,
}: Target): string {
	const book = SPELLINGS[abbrev]?.split(" ")[0] ?? abbrev;
	let label = `${book} ${chapter}`;
	if (verse !== undefined) label += `:${verse}`;
	if (chapterEnd !== undefined) {
		label +=
			verseEnd === undefined ? `-${chapterEnd}` : `-${chapterEnd}:${verseEnd}`;
	} else if (verseEnd !== undefined) {
		label += `-${verseEnd}`;
	}
	return label;
}
