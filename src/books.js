// The 66 books: number, USFM code, OSIS code, names, and every spelling we accept as input.
// Row: [USFM, OSIS, English name, Russian name, chapters, aliases separated by "|"]
const ROWS = [
  ['GEN', 'Gen', 'Genesis', 'Бытие', 50, 'ge|gn|быт|бт|1 моисея'],
  ['EXO', 'Exod', 'Exodus', 'Исход', 40, 'ex|исх|2 моисея'],
  ['LEV', 'Lev', 'Leviticus', 'Левит', 27, 'lv|лев|лв|3 моисея'],
  ['NUM', 'Num', 'Numbers', 'Числа', 36, 'nu|nm|чис|чс|4 моисея'],
  ['DEU', 'Deut', 'Deuteronomy', 'Второзаконие', 34, 'dt|втор|вт|5 моисея'],
  ['JOS', 'Josh', 'Joshua', 'Иисус Навин', 24, 'нав|ис нав|иис нав|иисуса навина|книга иисуса навина'],
  ['JDG', 'Judg', 'Judges', 'Судьи', 21, 'jgs|суд|судей|книга судей'],
  ['RUT', 'Ruth', 'Ruth', 'Руфь', 4, 'ru|руф|рф'],
  ['1SA', '1Sam', '1 Samuel', '1 Царств', 31, '1sm|1 цар|1 самуила'],
  ['2SA', '2Sam', '2 Samuel', '2 Царств', 24, '2sm|2 цар|2 самуила'],
  ['1KI', '1Kgs', '1 Kings', '3 Царств', 22, '1kin|3 цар'],
  ['2KI', '2Kgs', '2 Kings', '4 Царств', 25, '2kin|4 цар'],
  ['1CH', '1Chr', '1 Chronicles', '1 Паралипоменон', 29, '1chron|1 пар|1 хроник|1 летопись'],
  ['2CH', '2Chr', '2 Chronicles', '2 Паралипоменон', 36, '2chron|2 пар|2 хроник|2 летопись'],
  ['EZR', 'Ezra', 'Ezra', 'Ездра', 10, 'ездр|езд|ездры|1 ездры'],
  ['NEH', 'Neh', 'Nehemiah', 'Неемия', 13, 'ne|неем|неемии'],
  ['EST', 'Esth', 'Esther', 'Есфирь', 10, 'есф|эсфирь|есфири'],
  ['JOB', 'Job', 'Job', 'Иов', 42, 'jb|иова'],
  ['PSA', 'Ps', 'Psalms', 'Псалтирь', 150, 'psalm|pss|psm|пс|псал|псалом|псалмы|псалма'],
  ['PRO', 'Prov', 'Proverbs', 'Притчи', 31, 'pr|prv|притч|прит|пр|притчей|притчи соломона'],
  ['ECC', 'Eccl', 'Ecclesiastes', 'Екклесиаст', 12, 'qoh|qoheleth|еккл|екк|екклезиаст|экклезиаст'],
  ['SNG', 'Song', 'Song of Songs', 'Песнь Песней', 8, 'sol|sos|song of solomon|canticles|cant|песн|песнь|песни песней'],
  ['ISA', 'Isa', 'Isaiah', 'Исаия', 66, 'is|ис|исаии|исайя'],
  ['JER', 'Jer', 'Jeremiah', 'Иеремия', 52, 'jr|иер|иеремии'],
  ['LAM', 'Lam', 'Lamentations', 'Плач Иеремии', 5, 'плач|плч'],
  ['EZK', 'Ezek', 'Ezekiel', 'Иезекииль', 48, 'eze|иез|иезекииля'],
  ['DAN', 'Dan', 'Daniel', 'Даниил', 12, 'dn|дан|даниила'],
  ['HOS', 'Hos', 'Hosea', 'Осия', 14, 'ос|осии'],
  ['JOL', 'Joel', 'Joel', 'Иоиль', 3, 'joe|jl|иоил|иоиля'],
  ['AMO', 'Amos', 'Amos', 'Амос', 9, 'am|ам|амоса'],
  ['OBA', 'Obad', 'Obadiah', 'Авдий', 1, 'ob|авд|авдия'],
  ['JON', 'Jonah', 'Jonah', 'Иона', 4, 'ион|ионы'],
  ['MIC', 'Mic', 'Micah', 'Михей', 7, 'мих|михея'],
  ['NAM', 'Nah', 'Nahum', 'Наум', 3, 'na|наума'],
  ['HAB', 'Hab', 'Habakkuk', 'Аввакум', 3, 'авв|аввакума'],
  ['ZEP', 'Zeph', 'Zephaniah', 'Софония', 3, 'соф|софонии'],
  ['HAG', 'Hag', 'Haggai', 'Аггей', 2, 'агг|аггея'],
  ['ZEC', 'Zech', 'Zechariah', 'Захария', 14, 'зах|захарии'],
  ['MAL', 'Mal', 'Malachi', 'Малахия', 4, 'мал|малахии'],
  ['MAT', 'Matt', 'Matthew', 'От Матфея', 28, 'mt|мф|мат|матф|матфея|матфей|евангелие от матфея'],
  ['MRK', 'Mark', 'Mark', 'От Марка', 16, 'mar|mk|mr|мк|мар|марк|марка|евангелие от марка'],
  ['LUK', 'Luke', 'Luke', 'От Луки', 24, 'lk|лк|лук|лука|луки|евангелие от луки'],
  ['JHN', 'John', 'John', 'От Иоанна', 21, 'joh|jn|ин|иоан|иоанн|иоанна|евангелие от иоанна'],
  ['ACT', 'Acts', 'Acts', 'Деяния', 28, 'ac|acts of the apostles|деян|дея|деяния апостолов'],
  ['ROM', 'Rom', 'Romans', 'Римлянам', 16, 'ro|rm|рим|к римлянам'],
  ['1CO', '1Cor', '1 Corinthians', '1 Коринфянам', 16, '1 кор|1 к коринфянам'],
  ['2CO', '2Cor', '2 Corinthians', '2 Коринфянам', 13, '2 кор|2 к коринфянам'],
  ['GAL', 'Gal', 'Galatians', 'Галатам', 6, 'ga|гал|к галатам'],
  ['EPH', 'Eph', 'Ephesians', 'Ефесянам', 6, 'еф|ефес|к ефесянам'],
  ['PHP', 'Phil', 'Philippians', 'Филиппийцам', 4, 'phi|флп|фил|филип|к филиппийцам'],
  ['COL', 'Col', 'Colossians', 'Колоссянам', 4, 'кол|к колоссянам'],
  ['1TH', '1Thess', '1 Thessalonians', '1 Фессалоникийцам', 5, '1thes|1 фес|1 к фессалоникийцам'],
  ['2TH', '2Thess', '2 Thessalonians', '2 Фессалоникийцам', 3, '2thes|2 фес|2 к фессалоникийцам'],
  ['1TI', '1Tim', '1 Timothy', '1 Тимофею', 6, '1 тим|1 к тимофею'],
  ['2TI', '2Tim', '2 Timothy', '2 Тимофею', 4, '2 тим|2 к тимофею'],
  ['TIT', 'Titus', 'Titus', 'Титу', 3, 'ti|тит|к титу'],
  ['PHM', 'Phlm', 'Philemon', 'Филимону', 1, 'philem|флм|филим|к филимону'],
  ['HEB', 'Heb', 'Hebrews', 'Евреям', 13, 'евр|к евреям'],
  ['JAS', 'Jas', 'James', 'Иакова', 5, 'jam|jm|иак|послание иакова'],
  ['1PE', '1Pet', '1 Peter', '1 Петра', 5, '1pt|1 пет|1 петр'],
  ['2PE', '2Pet', '2 Peter', '2 Петра', 3, '2pt|2 пет|2 петр'],
  ['1JN', '1John', '1 John', '1 Иоанна', 5, '1jo|1joh|1 ин|1 иоан'],
  ['2JN', '2John', '2 John', '2 Иоанна', 1, '2jo|2joh|2 ин|2 иоан'],
  ['3JN', '3John', '3 John', '3 Иоанна', 1, '3jo|3joh|3 ин|3 иоан'],
  ['JUD', 'Jude', 'Jude', 'Иуды', 1, 'jd|иуд|иуда|послание иуды'],
  ['REV', 'Rev', 'Revelation', 'Откровение', 22, 'rv|re|apocalypse|revelations|откр|отк|апокалипсис'],
];

export const BOOKS = ROWS.map(([usfm, osis, en, ru, chapters, aliases], i) => ({
  n: i + 1, usfm, osis, en, ru, chapters, aliases: aliases.split('|'),
}));

export const key = (s) => s.toLowerCase().replace(/ё/g, 'е').replace(/[\s.]+/g, '');

const INDEX = new Map();
for (const b of BOOKS) for (const a of [b.usfm, b.osis, b.en, b.ru, ...b.aliases]) INDEX.set(key(a), b);

/** Finds a book by any known spelling; an unambiguous beginning of an English or Russian name also works. */
export function findBook(name) {
  let k = key(name)
    .replace(/^(iii|3rd|third)(?=[a-z]{2})/, '3')
    .replace(/^(ii|2nd|second)(?=[a-z]{2})/, '2')
    .replace(/^(1st|first)(?=[a-z]{2})/, '1')
    .replace(/^i(?=(sam|kin|kgs|chr|cor|the|tim|pet|joh))/, '1')
    .replace(/^([1-4])-?(я|е|ая|ое)(?=[а-я]{2})/, '$1');
  const exact = INDEX.get(k);
  if (exact) return exact;
  if (k.length < 3) return undefined;
  const hits = BOOKS.filter((b) => key(b.en).startsWith(k) || key(b.ru).startsWith(k));
  return hits.length === 1 ? hits[0] : undefined;
}

export const encode = (book, chapter, verse) => book * 1_000_000 + chapter * 1000 + verse;
export const decode = (ref) => ({
  book: Math.floor(ref / 1_000_000), chapter: Math.floor(ref / 1000) % 1000, verse: ref % 1000,
});
