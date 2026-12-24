// Reads references the way people and models write them: "John 3:16-18", "Ps 23", "1Cor.13.4-7", "Ин 3:16; Рим 8:28,31".
import { BOOKS, decode, encode, findBook } from './books.js';

export class UserError extends Error {}

/** Which verse numbers a reference uses. Russian book names mean Synodal numbers unless the caller says otherwise. */
export const numberingOf = (text, numbering) => (numbering && numbering !== 'auto' ? numbering : /[а-яё]/i.test(text) ? 'synodal' : 'kjv');

const END = 999;
const chapterEnd = (book, chapter) => encode(book, chapter, END);

/** @returns {{from: number, to: number}[]} inclusive ranges */
export function parseReference(input) {
  const text = input.trim()
    .replace(/[‐‑‒–—―−]/g, '-').replace(/\s+/g, ' ')
    .replace(/([A-Za-zА-Яа-яЁё])\.(?=\d)/g, '$1 ').replace(/(\d)\.(?=\d)/g, '$1:').replace(/(\d)\s*:\s*(?=\d)/g, '$1:');
  const out = [];
  let book = null;
  for (const part of text.split(';').map((s) => s.trim()).filter(Boolean)) {
    const m = /^((?:[1-4]|I{1,3}|1st|2nd|3rd)?\s*-?\s*[^\d:,]*?[^\d:,\s-][^\d:,-]*?)?\s*(\d[\d:,\s-]*[a-c]?)?$/iu.exec(part);
    if (!m || (!m[1] && !book)) throw new UserError(`Cannot read the reference "${part}". Write it like "John 3:16-18", "Ps 23" or "Ин 3:16".`);
    if (m[1]) {
      book = findBook(m[1]);
      if (!book) throw new UserError(`Unknown book "${m[1].trim()}". Use an English or Russian name or the OSIS code, for example "1 Cor", "1Cor", "1 Кор".`);
    }
    const n = book.n;
    const nums = (m[2] ?? '').replace(/[\sa-c]/gi, '');
    if (!nums) { out.push({ from: encode(n, 1, 0), to: chapterEnd(n, book.chapters) }); continue; }
    let chapter = null;
    const single = book.chapters === 1;
    for (const piece of nums.split(',').filter(Boolean)) {
      const p = /^(?:(\d+):)?(\d+)(?:-(?:(\d+):)?(\d+))?$/.exec(piece);
      if (!p) throw new UserError(`Cannot read "${piece}" in "${part}".`);
      const [, c1, a, c2, z] = p.map((x) => (x === undefined ? undefined : +x));
      if (c1 === undefined && chapter === null && !single) { // whole chapters: "Rom 8", "Gen 1-3", "Matt 5-7:29"
        check(book, a); check(book, c2 ?? z ?? a);
        out.push({ from: encode(n, a, 0), to: c2 ? encode(n, c2, z) : chapterEnd(n, z ?? a) });
        continue;
      }
      if (c1 !== undefined) chapter = c1; else if (chapter === null) chapter = 1;
      if (single && c1 === undefined && a === 1 && z === undefined && nums === '1') { out.push({ from: encode(n, 1, 0), to: chapterEnd(n, 1) }); continue; }
      check(book, chapter);
      const last = c2 ?? chapter;
      check(book, last);
      out.push({ from: encode(n, chapter, a), to: encode(n, last, z ?? a) });
      chapter = last;
    }
  }
  if (!out.length) throw new UserError('The reference is empty.');
  for (const r of out) if (r.to < r.from) throw new UserError('A range must go from the earlier verse to the later one.');
  return out;
}

function check(book, chapter) {
  if (chapter < 1 || chapter > book.chapters) throw new UserError(`${book.en} has ${book.chapters} chapter${book.chapters > 1 ? 's' : ''}, not ${chapter}.`);
}

const GROUPS = {
  ot: [1, 39], 'old testament': [1, 39], 'вз': [1, 39], 'ветхий завет': [1, 39],
  nt: [40, 66], 'new testament': [40, 66], 'нз': [40, 66], 'новый завет': [40, 66],
  torah: [1, 5], pentateuch: [1, 5], law: [1, 5], 'пятикнижие': [1, 5],
  history: [6, 17], poetry: [18, 22], wisdom: [18, 22], prophets: [23, 39], 'пророки': [23, 39],
  'major prophets': [23, 27], 'minor prophets': [28, 39],
  gospels: [40, 43], 'евангелия': [40, 43], paul: [45, 57], 'pauline epistles': [45, 57], epistles: [45, 65], 'послания': [45, 65],
};
export const GROUP_NAMES = Object.keys(GROUPS).filter((k) => /^[a-z]/.test(k));

/** A search scope: a testament, a group of books, a span of books ("Genesis-Joshua"), or any reference. */
export function parseScope(scope) {
  const out = [];
  for (const part of scope.split(';').map((s) => s.trim()).filter(Boolean)) {
    const g = GROUPS[part.toLowerCase().replace(/^the /, '')];
    if (g) { out.push({ from: encode(g[0], 0, 0), to: encode(g[1], END, END) }); continue; }
    const span = /^(\D*[^\d\s-]\D*?|[1-4] ?\D+?)\s*[-–—]\s*(\d? ?\p{L}[^\d]*)$/u.exec(part);
    const [a, b] = span ? [findBook(span[1]), findBook(span[2])] : [];
    if (a && b && a.n <= b.n) { out.push({ from: encode(a.n, 0, 0), to: encode(b.n, END, END) }); continue; }
    out.push(...parseReference(part));
  }
  return out;
}

const NAME = { en: (b) => (b.usfm === 'PSA' ? 'Psalm' : b.en), ru: (b) => (b.usfm === 'PSA' ? 'Псалом' : b.ru) };

export function format(ref, lang = 'en') {
  const { book, chapter, verse } = decode(ref);
  return `${NAME[lang](BOOKS[book - 1])} ${chapter}:${verse === 0 ? 'title' : verse}`;
}

/** Shortens a sorted list of refs: "John 3:16-18; 4:1". */
export function formatList(refs, lang = 'en') {
  const runs = [];
  for (const r of refs) {
    const last = runs.at(-1);
    if (last && r === last[1] + 1) last[1] = r; else if (!last || r !== last[1]) runs.push([r, r]);
  }
  let book = 0, chapter = 0;
  return runs.map(([a, z]) => {
    const d = decode(a);
    const v = `${d.verse || 'title'}${z > a ? `-${z % 1000}` : ''}`;
    const s = d.book !== book ? `; ${NAME[lang](BOOKS[d.book - 1])} ${d.chapter}:${v}` : d.chapter !== chapter ? `; ${d.chapter}:${v}` : `, ${v}`;
    ({ book, chapter } = d);
    return s;
  }).join('').replace(/^; /, '');
}
