import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createBible } from '../src/bible.js';
import { openDatabase } from '../src/db.js';
import { UserError, format, parseReference, parseScope } from '../src/reference.js';

const db = openDatabase();
const bible = createBible(db);
after(() => db.close());

const show = (s) => parseReference(s).map(({ from, to }) => (from === to ? format(from) : `${format(from)}-${to % 1_000_000}`)).join(' | ');
const read = (reference, ...translations) => bible.passage({ reference, translations, numbering: 'auto' });
const defaults = { translation: 'BSB', match: 'all', order: 'relevance', limit: 20, offset: 0, numbering: 'auto', min_votes: 1 };

test('reads the usual ways of writing a reference', () => {
  const cases = {
    'John 3:16': 'John 3:16', 'John.3.16': 'John 3:16', '1Cor.13.4-7': '1 Corinthians 13:4-13007', 'I Cor 13:4': '1 Corinthians 13:4',
    'Ин 3:16': 'John 3:16', '1 Кор. 13:4': '1 Corinthians 13:4', '1-е Коринфянам 13:4': '1 Corinthians 13:4', 'Песн 2:1': 'Song of Songs 2:1',
    'Rom 8:28,31; Eph 2:8': 'Romans 8:28 | Romans 8:31 | Ephesians 2:8', 'Gen 1:1-2:3': 'Genesis 1:1-2003', 'Gen 1:1–3': 'Genesis 1:1-1003',
    'Jude 3': 'Jude 1:3', 'Ps 23': 'Psalm 23:title-23999', 'Rom 1:1; 2:1': 'Romans 1:1 | Romans 2:1', '2 Samuel 7:12': '2 Samuel 7:12',
    'Song of Solomon 1:2': 'Song of Songs 1:2', '3 John 2': '3 John 1:2', 'First John 4:8': '1 John 4:8', 'Philippians 4:13b': 'Philippians 4:13',
  };
  for (const [input, expected] of Object.entries(cases)) assert.equal(show(input), expected, input);
  for (const bad of ['Hezekiah 3:1', 'John 22', 'hello', '3:16', 'John 3:18-16']) assert.throws(() => parseReference(bad), UserError, bad);
});

test('reads search scopes', () => {
  const books = (s) => parseScope(s).map(({ from, to }) => [Math.floor(from / 1e6), Math.floor(to / 1e6)]);
  assert.deepEqual(books('NT'), [[40, 66]]);
  assert.deepEqual(books('Ветхий Завет'), [[1, 39]]);
  assert.deepEqual(books('Genesis-Joshua'), [[1, 6]]);
  assert.deepEqual(books('1 Samuel - 2 Kings'), [[9, 12]]);
  assert.deepEqual(books('Romans; Galatians'), [[45, 45], [48, 48]]);
  assert.deepEqual(books('John 3:1-16'), [[43, 43]]);
});

test('lines up Synodal and English verse numbers', () => {
  const pairs = {
    'Ps 23:1': 'Псалом 22:1', 'Ps 51:1': 'Псалом 50:3', 'Ps 10:1': 'Псалом 9:22', 'Ps 116:10': 'Псалом 115:1', 'Ps 147:12': 'Псалом 147:1', 'Ps 150:6': 'Псалом 150:6',
    'Ps 13:5': 'Псалом 12:6', 'Ps 90:12': 'Псалом 89:12', 'Num 13:1': 'Числа 13:2', 'Josh 6:1': 'Иисус Навин 5:16', '1 Sam 23:29': '1 Царств 24:1', 'Job 41:1': 'Иов 40:20',
    'Prov 13:24': 'Притчи 13:25', 'Eccl 5:1': 'Екклесиаст 4:17', 'Isa 3:25': 'Исаия 3:24', 'Dan 4:1': 'Даниил 3:31', 'Hos 14:1': 'Осия 14:2', 'Jonah 1:17': 'Иона 2:1', 'Mal 4:5': 'Малахия 4:5',
    'Rom 16:25': 'Римлянам 14:24', '2 Cor 13:14': '2 Коринфянам 13:13', '3 John 14': '3 Иоанна 1:14-15',
  };
  for (const [en, ru] of Object.entries(pairs)) assert.match(bible.convert({ reference: en, numbering: 'auto' }), new RegExp(`SYN: ${ru}$`, 'm'), en);
});

test('reads passages word for word, each translation under its own numbers', () => {
  assert.match(read('John 3:16', 'KJV'), /16 For God so loved the world, that he gave his only begotten Son/);
  const both = read('Пс 22:1', 'SYN', 'BSB');
  assert.match(both, /Господь - Пастырь мой/);
  assert.match(both, /Psalm 23:1\n1 A Psalm of David\. The LORD is my shepherd/);
  assert.match(read('Притчи 13:14', 'SYN', 'KJV'), /У сына лукавого[\s\S]*no matching verses/);
  assert.match(read('Acts 8:37', 'BSB', 'KJV'), /leave them out[\s\S]*I believe that Jesus Christ is the Son of God/);
  assert.match(read('Psalms', 'KJV'), /Cut at 200 verses of 2461/);
  assert.throws(() => read('John 3:99', 'KJV'), /No such verse/);
  assert.throws(() => read('John 3:16', 'NIV'), /Unknown translation "NIV"/);
});

test('searches by any word form, inside a scope, with paging', () => {
  const search = (args) => bible.search({ ...defaults, ...args });
  assert.match(search({ query: 'возлюбил мир', translation: 'SYN', scope: 'John 3' }), /Иоанна 3:16/);
  assert.match(search({ query: 'Lord shepherd', scope: 'Ps 23' }), /^1 verse /);
  assert.match(search({ query: 'пастырь', translation: 'SYN', scope: 'Ps 23' }), /Псалом 22:1/);
  const all = +/^(\d+)/.exec(search({ query: 'grace' }))[1];
  const parts = ['OT', 'NT'].map((scope) => +/^(\d+)/.exec(search({ query: 'grace', scope }))[1]);
  assert.equal(parts[0] + parts[1], all);
  const page = (offset) => search({ query: 'grace', order: 'canonical', limit: 5, offset }).split('\n').filter((l) => / — /.test(l));
  assert.deepEqual([...page(0), ...page(5)], search({ query: 'grace', order: 'canonical', limit: 10 }).split('\n').filter((l) => / — /.test(l)));
  assert.match(search({ query: 'zzzz' }), /^No verses found/);
  assert.match(search({ query: 'любовь' }), /for Russian words use SYN/);
  assert.match(search({ query: '"love" OR (NOT* faith' }), /./); // search syntax in the query is plain text
});

test('shows the original text, the lexicon and the concordance', () => {
  assert.match(bible.original({ reference: 'John 1:1', numbering: 'auto', morphology: true }), /λόγος, \(logos\) — Word, — G3056 — Noun Nominative Singular Masculine/);
  assert.match(bible.original({ reference: 'Быт 1:1', numbering: 'auto' }), /H7225/);
  const look = (query) => bible.lexicon({ query, limit: 5 });
  for (const [query, id] of Object.entries({ hesed: 'H2617', chesed: 'H2617', agape: 'G26', logos: 'G3056', shalom: 'H7965', ruach: 'H7307', torah: 'H8451', elohim: 'H430', yahweh: 'H3068', adonai: 'H136', berit: 'H1285', kavod: 'H3519', 'ἀγάπη': 'G26', 'חסד': 'H2617', g0026: 'G26' })) {
    assert.match(look(query), new RegExp(`^# ${id} `), query);
  }
  assert.match(look('mercy'), /G1656/);
  assert.match(look('G99999'), /no Strong's number/);
  assert.match(bible.concordance({ ...defaults, strong: 'G26', scope: '1 John' }), /18 uses in 14 verses/);
  assert.throws(() => bible.concordance({ ...defaults, strong: 'love' }), /not a Strong's number/);
});

test('finds cross-references, people and places', () => {
  assert.match(bible.crossReferences({ ...defaults, reference: 'John 3:16', limit: 3 }), /Romans 5:8 \[\d+\] But God proves His love/);
  assert.match(bible.names({ name: 'Bethlehem' }), /31\.70\d*, 35\.2/);
  assert.match(bible.names({ name: 'Mary Magdalene' }), /first witness/);
  assert.match(bible.names({ reference: 'Лк 2:4', numbering: 'auto' }), /### Bethlehem[\s\S]*### Nazareth/);
  assert.throws(() => bible.names({}), /either a name or a reference/);
});
