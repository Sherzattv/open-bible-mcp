// Works out how a translation's verse numbers line up with the KJV numbers.
// Uses the "Expanded" section of STEPBible's TVTMS: each row renumbers one verse if its tests hold for the text.
import { findBook, encode } from '../src/books.js';

const one = (s) => {
  const m = /^(\w{3})\.(\d+):(Title|\d+)/.exec(s.trim());
  const b = m && findBook(m[1]);
  return b ? encode(b.n, +m[2], m[3] === 'Title' ? 0 : +m[3]) : null;
};

/** "Gen.5:32; 6:1", "Gen.31:1-3", "Gen.2:25-3:1" → list of refs. `last(chapterRef)` gives a chapter's last verse. */
function many(s, last) {
  const out = [];
  let book = null, ch = 0;
  for (const part of s.split(';')) {
    const m = /^\s*(?:(\w{3})\.)?(\d+):(Title|\d+)[!.*\w]*(?:-(?:(\d+):)?(\d+))?/.exec(part);
    if (!m) continue;
    if (m[1]) book = findBook(m[1]);
    if (!book) return [];
    ch = +m[2];
    const from = m[3] === 'Title' ? 0 : +m[3];
    const toCh = m[4] ? +m[4] : ch, to = m[5] ? +m[5] : from;
    for (let c = ch; c <= toCh; c++) {
      const a = c === ch ? from : 1, z = c === toCh ? to : last(encode(book.n, c, 0));
      for (let v = a; v <= z; v++) out.push(encode(book.n, c, v));
    }
  }
  return out;
}

// Places where the TVTMS tests misjudge the eBible texts. Each was checked by reading both texts side by side.
const same = (b, c, from, to, shift = 0) => Object.fromEntries(
  Array.from({ length: to - from + 1 }, (_, i) => [`${b} ${c}:${from + i}`, [`${b} ${c}:${from + i + shift}`]]));
const FIXES = {
  all: same('MAL', 4, 4, 6),
  russyn: {
    'PSA 12:1': ['PSA 13:0'], 'PSA 12:2': ['PSA 13:1'], 'PSA 12:3': ['PSA 13:2'], 'PSA 12:4': ['PSA 13:3'],
    'PSA 12:5': ['PSA 13:4'], 'PSA 12:6': ['PSA 13:5', 'PSA 13:6'],
    'PSA 89:1': ['PSA 90:0'], 'PSA 89:2': ['PSA 90:1'], 'PSA 89:3': ['PSA 90:2'], 'PSA 89:4': ['PSA 90:3'],
    'PSA 89:5': ['PSA 90:4'], 'PSA 89:6': ['PSA 90:5', 'PSA 90:6'],
    'PRO 13:14': [], ...same('PRO', 13, 15, 26, -1), // 13:14 comes from the Septuagint
    'ISA 3:19': ['ISA 3:19', 'ISA 3:20'], ...same('ISA', 3, 20, 25, 1),
    '2CO 11:32': ['2CO 11:32', '2CO 11:33'],
  },
  engwebp: { 'ROM 14:24': ['ROM 16:25'], 'ROM 14:25': ['ROM 16:26'], 'ROM 14:26': ['ROM 16:27'] },
};
const plain = (s) => { const [, b, c, v] = /^(\w{3}) (\d+):(\d+)$/.exec(s); return encode(findBook(b).n, +c, +v); };

/** @param verses Map ref → text in the translation's own numbering. @returns Map ref → KJV refs (empty = no KJV verse). */
export function alignToKjv(id, tvtms, verses, kjv) {
  const lastOf = (m) => {
    const l = new Map();
    for (const r of m.keys()) { const c = r - (r % 1000); l.set(c, Math.max(l.get(c) ?? 0, r % 1000)); }
    return (c) => l.get(c) ?? 0;
  };
  const last = lastOf(verses), kjvLast = lastOf(kjv);
  const len = (s) => { const [, r, , k] = /^(.*?)(\*(\d+))?$/.exec(s.trim()); return (verses.get(one(r)) ?? '').length * (k ? +k : 1); };
  const holds = (t) => {
    t = t.trim();
    if (!t) return true;
    let m;
    if (/TextBeforeV1/.test(t)) return /NotExist/.test(t);
    if ((m = /^(.+)=(Exist|NotExist|Last)$/.exec(t))) {
      const sub = /:\d+\.[1-9]/.test(m[1]), r = one(m[1]);
      if (m[2] === 'Last') return r !== null && last(r - (r % 1000)) === r % 1000;
      return (!sub && r !== null && verses.has(r)) === (m[2] === 'Exist');
    }
    if ((m = /^(.+?)([<>])(.+)$/.exec(t))) return m[2] === '<' ? len(m[1]) < len(m[3]) : len(m[1]) > len(m[3]);
    return false;
  };
  const map = new Map();
  const body = tvtms.slice(tvtms.indexOf('#DataStart(Expanded)'), tvtms.indexOf('#DataEnd(Expanded)'));
  for (const line of body.split(/\r?\n/)) {
    const f = line.split('\t');
    if (f.length < 9 || /[!*]/.test(f[1])) continue;
    if (!/^(Keep verse|Renumber verse|Renumber title|Concatenation|DividedPrev|DividedNext|Psalm title)/.test(f[3])) continue;
    const src = one(f[1]);
    if (src === null || !verses.has(src) || !f[8].split('&').every(holds)) continue;
    const to = many(f[2], kjvLast).filter((r) => r % 1000 === 0 || kjv.has(r)); // drops the Greek additions to Esther
    if (to.length) map.set(src, [...new Set([...(map.get(src) ?? []), ...to])]);
  }
  for (const [from, to] of Object.entries({ ...FIXES.all, ...FIXES[id] })) {
    if (verses.has(plain(from))) map.set(plain(from), to.map(plain));
  }
  for (const r of verses.keys()) if (!map.has(r)) map.set(r, kjv.has(r) ? [r] : []);
  return map;
}
