// Builds data/bible.sqlite.br from the open sources listed in sources.js.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import zlib from 'node:zlib';
import { BOOKS, encode, findBook } from '../src/books.js';
import { stems } from '../src/stem.js';
import { FILES, TRANSLATIONS } from './sources.js';
import { alignToKjv } from './versification.js';

const root = path.join(import.meta.dirname, '..');
const cache = path.join(root, '.cache');
const out = path.join(root, 'data', 'bible.sqlite');
fs.mkdirSync(cache, { recursive: true });
fs.mkdirSync(path.dirname(out), { recursive: true });

await Promise.all(Object.entries(FILES).map(async ([name, url]) => {
  const file = path.join(cache, name);
  if (fs.existsSync(file)) return;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}));
const read = (name) => fs.readFileSync(path.join(cache, name), 'utf8').replace(/^\uFEFF/, '');
const unzip = (zip, inner) =>
  execFileSync('unzip', ['-p', path.join(cache, zip), inner], { maxBuffer: 1 << 28 }).toString('utf8').replace(/^\uFEFF/, '');

/** "Gen.1.1", "1Kgs.2.3" → ref. */
const dotted = (s) => {
  const m = /^([1-3]?[A-Za-z]+)\.(\d+)\.(\d+)/.exec(s.trim());
  const b = m && findBook(m[1]);
  return b ? encode(b.n, +m[2], +m[3]) : null;
};
const strong = (s) => { const m = /([GH])0*(\d+)/.exec(s); return m && +m[2] > 0 ? m[1] + +m[2] : null; };
const clean = (s) => s
  .replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  .replace(/[ \t]+/g, ' ').replace(/ *\n[ \n]*/g, '\n').trim();
const report = {};

fs.rmSync(out, { force: true });
const db = new DatabaseSync(out);
db.exec(`
  PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;
  CREATE TABLE translation(code TEXT PRIMARY KEY, lang TEXT, title TEXT, numbering TEXT, source TEXT);
  CREATE TABLE verse(id INTEGER PRIMARY KEY, tr TEXT, ref INTEGER, text TEXT);
  CREATE UNIQUE INDEX verse_ref ON verse(tr, ref);
  -- verse numbers of each translation lined up with KJV numbers; kjv % 1000 = 0 is a psalm title
  CREATE TABLE align(tr TEXT, ref INTEGER, kjv INTEGER, PRIMARY KEY(tr, ref, kjv)) WITHOUT ROWID;
  CREATE INDEX align_kjv ON align(tr, kjv);
  CREATE VIRTUAL TABLE verse_fts USING fts5(stems, content='', tokenize="unicode61 remove_diacritics 0");
  CREATE TABLE word(kjv INTEGER, n INTEGER, text TEXT, translit TEXT, gloss TEXT, strongs TEXT, morph TEXT, editions TEXT,
    PRIMARY KEY(kjv, n)) WITHOUT ROWID;
  CREATE TABLE occurrence(strong TEXT, kjv INTEGER, n INTEGER, PRIMARY KEY(strong, kjv, n)) WITHOUT ROWID;
  CREATE TABLE morph(code TEXT PRIMARY KEY, meaning TEXT) WITHOUT ROWID;
  CREATE TABLE lexicon(strong TEXT PRIMARY KEY, lemma TEXT, translit TEXT, pron TEXT, gloss TEXT, origin TEXT,
    definition TEXT, kjv_usage TEXT, article TEXT) WITHOUT ROWID;
  CREATE TABLE xref(kjv INTEGER, target INTEGER, target_end INTEGER, votes INTEGER, PRIMARY KEY(kjv, target, target_end)) WITHOUT ROWID;
  CREATE TABLE entity(id TEXT PRIMARY KEY, kind TEXT, name TEXT, brief TEXT, about TEXT, relations TEXT, strongs TEXT, sites TEXT) WITHOUT ROWID;
  CREATE TABLE entity_name(name TEXT, id TEXT, PRIMARY KEY(name, id)) WITHOUT ROWID;
  CREATE TABLE entity_ref(kjv INTEGER, id TEXT, PRIMARY KEY(kjv, id)) WITHOUT ROWID;
  CREATE INDEX entity_ref_id ON entity_ref(id);
  BEGIN;
`);

// ---------- translations ----------
const texts = new Map();
for (const t of TRANSLATIONS) {
  const verses = new Map();
  for (const line of unzip(`${t.id}.zip`, `${t.id}_vpl.txt`).split(/\r?\n/)) {
    const m = /^(\w{3}) (\d+):(\d+) (.+)$/.exec(line);
    if (!m) continue;
    const text = m[4].replace(/¶/g, '').replace(/\s+/g, ' ').trim();
    if (text) verses.set(encode(findBook(m[1]).n, +m[2], +m[3]), text);
  }
  texts.set(t.code, verses);
}
const kjv = texts.get('KJV');
const tvtms = read('tvtms.txt');
{
  const tr = db.prepare('INSERT INTO translation VALUES (?,?,?,?,?)');
  const verse = db.prepare('INSERT INTO verse(id, tr, ref, text) VALUES (?,?,?,?)');
  const fts = db.prepare('INSERT INTO verse_fts(rowid, stems) VALUES (?,?)');
  const align = db.prepare('INSERT INTO align VALUES (?,?,?)');
  let id = 0;
  for (const t of TRANSLATIONS) {
    const verses = texts.get(t.code);
    tr.run(t.code, t.lang, t.title, t.numbering, `https://ebible.org/details.php?id=${t.id}`);
    for (const [ref, text] of verses) {
      verse.run(++id, t.code, ref, text);
      fts.run(id, stems(text, t.lang).join(' '));
    }
    const map = t.code === 'KJV' ? new Map([...kjv.keys()].map((r) => [r, [r]])) : alignToKjv(t.id, tvtms, verses, kjv);
    const covered = new Set();
    for (const [ref, to] of map) for (const k of to) { align.run(t.code, ref, k); covered.add(k); }
    report[t.code] = { verses: verses.size, kjvVersesWithoutMatch: [...kjv.keys()].filter((r) => !covered.has(r)).length };
  }
}

// ---------- morphology codes ----------
const morphs = new Map();
for (const file of ['tegmc.txt', 'tehmc.txt']) {
  const lines = read(file).split(/\r?\n/);
  for (let i = 0; i < lines.length - 1; i++) {
    const m = /^(\S+)\tFunction=/.exec(lines[i]);
    if (m) morphs.set(m[1], lines[i + 1].replace(/["\t]/g, ' ').replace(/\s+/g, ' ').trim());
  }
}

// ---------- Hebrew and Greek words ----------
{
  const word = db.prepare('INSERT INTO word VALUES (?,?,?,?,?,?,?,?)');
  const occ = db.prepare('INSERT OR IGNORE INTO occurrence VALUES (?,?,?)');
  const count = new Map(), used = new Set(), unknown = new Map();
  let total = 0;
  for (const file of Object.keys(FILES).filter((f) => /^ta[hg][on]t/.test(f))) {
    const greek = file.startsWith('tagnt');
    for (const line of read(file).split(/\r?\n/)) {
      const m = /^([1-3A-Z]\w\w\.\d+\.\d+)(?:\[(\d+)\.(\d+)\])?[^#\t]*#\d+=(\S+)\t/.exec(line);
      if (!m) continue;
      let ref = dotted(m[1]);
      if (m[2]) ref = encode(Math.floor(ref / 1e6), +m[2], +m[3]); // [n.n] is the KJV number where it differs
      const f = line.split('\t').map((x) => x.trim());
      const n = (count.get(ref) ?? 0) + 1;
      count.set(ref, n);
      let text, translit, morph, list;
      if (greek) {
        const w = /^(.*?)\s*\(([^)]*)\)/.exec(f[1]);
        [text, translit] = w ? [w[1], w[2]] : [f[1], ''];
        const parts = f[3].split(/\s*\+\s*/).map((p) => p.split('='));
        list = parts.map((p) => strong(p[0]));
        morph = parts.map((p) => p[1]).filter(Boolean).join(' + ');
        for (const c of morph.split(' + ')) used.add(c);
      } else {
        text = f[1].replace(/[/\\]/g, '');
        translit = f[2].replace(/[/\\]/g, '');
        const main = [...f[4].matchAll(/\{([^}]*)\}/g)].map((x) => x[1]);
        list = (main.length ? main : f[4].split(/[/\\]/)).map(strong);
        const lang = f[5][0];
        morph = f[5].split('/').map((p, i) => (i ? lang + p : p)).join(' + ');
        for (const c of morph.split(' + ')) used.add(c);
      }
      list = [...new Set(list.filter((s) => s && +s.slice(1) < 9000))];
      const gloss = f[greek ? 2 : 3].replace(/^\{[\d.]+\}\s*/, '').replace(/\s*\/\s*/g, ' ').replace(/¶/g, '').trim();
      if (greek) text = text.normalize('NFC'); // the sources mix two code points for the same accent
      word.run(ref, n, text.replace(/¶/g, ''), translit, gloss, list.join(' '), morph, greek ? m[4] : m[4][0]);
      for (const s of list) occ.run(s, ref, n);
      total++;
    }
  }
  const ins = db.prepare('INSERT INTO morph VALUES (?,?)');
  for (const c of used) if (morphs.has(c)) ins.run(c, morphs.get(c)); else unknown.set(c, 1);
  report.words = { total, verses: count.size, kjvVersesWithout: [...kjv.keys()].filter((r) => !count.has(r)).length, unknownMorph: [...unknown.keys()].length, sample: [...unknown.keys()].slice(0, 12) };
}

// ---------- lexicon ----------
{
  const lex = new Map();
  const xml = (s) => clean(s.replace(/\s+/g, ' '));
  for (const [, id, body] of read('HebrewStrong.xml').matchAll(/<entry id="(H\d+)">([\s\S]*?)<\/entry>/g)) {
    const w = /<w ([^>]*)>([^<]*)<\/w>/.exec(body);
    const at = (k) => new RegExp(`${k}="([^"]*)"`).exec(w?.[1] ?? '')?.[1] ?? '';
    const tag = (k) => xml((new RegExp(`<${k}>([\\s\\S]*?)</${k}>`).exec(body)?.[1] ?? '').replace(/<w src="(H\d+)">[^<]*<\/w>/g, '$1'));
    lex.set(id, { lemma: w?.[2] ?? '', translit: at('xlit'), pron: at('pron'), origin: tag('source'), definition: tag('meaning'), usage: tag('usage') });
  }
  const bdb = new Map();
  for (const [, id, body] of read('BrownDriverBriggs.xml').matchAll(/<entry id="([^"]+)"[^>]*>([\s\S]*?)<\/entry>/g)) {
    bdb.set(id, xml(body.replace(/<status[\s\S]*?<\/status>/g, '').replace(/<sense n="([^"]+)">/g, ' <br/>$1. ').replace(/<sense>/g, ' <br/>')));
  }
  for (const [, body] of read('LexicalIndex.xml').matchAll(/<entry id="[^"]+">([\s\S]*?)<\/entry>/g)) {
    const x = /<xref ([^>]*)\/>/.exec(body)?.[1] ?? '';
    const e = lex.get(`H${/strong="(\d+)"/.exec(x)?.[1]}`);
    if (!e) continue;
    const def = xml(/<def>([\s\S]*?)<\/def>/.exec(body)?.[1] ?? '');
    (e.senses ??= []).push([def, bdb.get(/bdb="([^"]+)"/.exec(x)?.[1]) ?? '']);
  }
  for (const e of lex.values()) {
    if (!e.senses) continue;
    e.senses.sort((a, b) => b[1].length - a[1].length); // homonyms under one number: the word with the fuller article first
    e.gloss = [...new Set(e.senses.map(([def]) => def).filter(Boolean))].join('; ');
    e.article = e.senses.map(([, article]) => article).filter(Boolean).join('\n\n');
  }
  for (const [, num, body] of read('strongsgreek.xml').matchAll(/<entry strongs="(\d+)">([\s\S]*?)<\/entry>/g)) {
    const flat = body.replace(/<strongsref language="(\w)\w*" strongs="0*(\d+)"\/>/g, '$1$2').replace(/<greek [^>]*unicode="([^"]*)"[^>]*\/>/g, '$1');
    const tag = (k) => xml(new RegExp(`<${k}>([\\s\\S]*?)</${k}>`).exec(flat)?.[1] ?? '');
    const head = /<greek [^>]*unicode="([^"]*)" translit="([^"]*)"/.exec(body);
    if (!head) continue;
    lex.set(`G${+num}`, { lemma: head[1], translit: head[2], pron: /<pronunciation strongs="([^"]*)"/.exec(body)?.[1] ?? '', origin: tag('strongs_derivation'), definition: tag('strongs_def'), usage: tag('kjv_def').replace(/^:--\s*/, '') });
  }
  for (const line of read('tbesg.txt').split(/\r?\n/)) {
    const f = line.split('\t');
    if (!/^G\d{4}/.test(f[0]) || f.length < 8) continue;
    const id = strong(f[0]);
    const e = lex.get(id) ?? { lemma: f[3], translit: f[4] };
    lex.set(id, e);
    if (e.article) continue; // the first line is the main sense; later ones split names by person
    e.gloss = f[6].trim();
    e.article = clean(f[7].replace(/__/g, ''));
  }
  const ins = db.prepare('INSERT INTO lexicon VALUES (?,?,?,?,?,?,?,?,?)');
  for (const [id, e] of lex) ins.run(id, id[0] === 'G' ? e.lemma.normalize('NFC') : e.lemma, e.translit, e.pron ?? '', e.gloss ?? '', e.origin ?? '', e.definition ?? '', e.usage ?? '', e.article ?? '');
  report.lexicon = { entries: lex.size, withArticle: [...lex.values()].filter((e) => e.article).length };
}

// ---------- cross-references ----------
{
  const ins = db.prepare('INSERT OR IGNORE INTO xref VALUES (?,?,?,?)');
  let kept = 0, bad = 0;
  for (const line of unzip('xref.zip', 'cross_references.txt').split(/\r?\n/).slice(1)) {
    const [from, to, votes] = line.split('\t');
    if (!to) continue;
    const [a, z = a] = to.split('-').map(dotted);
    const f = dotted(from);
    if (!kjv.has(f) || !kjv.has(a) || !kjv.has(z) || z < a) { bad++; continue; }
    ins.run(f, a, z, +votes);
    kept++;
  }
  report.xref = { kept, bad };
}

// ---------- people and places ----------
{
  const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const ent = new Map();
  let kind = null, cur = null;
  const bare = (s) => (s ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  const people = (s) => bare(s).split(/\s*[,+]\s*/).map((p) => p.replace(/@.*$/, '').replace(/_/g, ' ').trim()).filter((p) => p && !/^[>\-–]/.test(p)).join(', ');
  for (const line of read('tipnr.txt').split(/\r?\n/)) {
    const f = line.split('\t').map((x) => x.trim());
    if (line.startsWith('$')) {
      kind = /EXCLUDED/.test(line) ? null : /PLACE\+PERSON/.test(line) ? 'people group or place' : /PERSON/.test(line) ? 'person' : /PLACE/.test(line) ? 'place' : /OTHER/.test(line) ? 'other' : kind;
      cur = null;
      continue;
    }
    if (!kind) continue;
    const head = /^([^@\t–]+)@([1-3]?[A-Z]\w+\.[^=\t]+)=([GH]\d+\w*)/.exec(line);
    if (head) {
      const id = `${head[1]}@${head[2]}`;
      cur = { id, kind, name: head[1].split('|')[0].replace(/_/g, ' '), names: new Set([head[1].split('|')[0]]), refs: new Set(), strongs: new Set([strong(head[3])]), brief: '', about: '', rel: [] };
      if (kind === 'person') {
        cur.brief = bare(f[1]);
        for (const [label, v] of [['parents', f[2]], ['siblings', f[3]], ['partners', f[4]], ['children', f[5]]]) if (people(v)) cur.rel.push(`${label}: ${people(v)}`);
      }
      if (f[6] && !f[6].startsWith('>')) cur.rel.push(bare(f[6]));
      ent.set(id, cur);
    } else if (cur && line.startsWith('–') && !/^– Total/.test(line)) {
      if (strong(f[2] ?? '')) cur.strongs.add(strong(f[2]));
      for (const part of (f[3] ?? '').split(';')) for (const nm of part.replace(/=.*$/, '').split(/,| or /)) if (nm.trim()) cur.names.add(nm.trim());
      for (const cell of f.slice(4)) for (const r of cell.split(';')) { const ref = dotted(r); if (ref && kjv.has(ref)) cur.refs.add(ref); }
    } else if (cur && line.startsWith('@Brief=')) { const b = bare(line.slice(7)); if (b) cur.brief = b; }
    else if (cur && line.startsWith('@Short=')) cur.about = bare(line.slice(7)).replace(/\s*\(Multiple references[^)]*\)/, '');
  }
  const osm = new Set(), sites = new Map();
  for (const l of read('modern.jsonl').split('\n')) if (l) { const j = JSON.parse(l); if (j.coordinates_source?.type === 'osm') osm.add(j.id); }
  let withSite = 0;
  const places = [...ent.values()].filter((e) => e.kind !== 'person' && e.kind !== 'other');
  // OpenBible and TIPNR name the same place slightly differently: first by id, then by shared name and mostly shared verses
  const match = (id, names, refs) => {
    const byId = ent.get(id) ?? (id && places.find((e) => e.id.startsWith(`${id}-`)));
    if (byId) return byId;
    const keys = new Set(names.map(norm));
    const near = places.filter((e) => [...e.names].some((n) => keys.has(norm(n))))
      .map((e) => [refs.filter((r) => e.refs.has(r)).length, e]).sort((x, y) => y[0] - x[0])[0];
    return near && near[0] * 2 >= Math.max(1, refs.length) ? near[1] : undefined;
  };
  for (const l of read('ancient.jsonl').split('\n')) {
    if (!l) continue;
    const j = JSON.parse(l);
    const found = [];
    for (const i of j.identifications ?? []) {
      const r = i.resolutions?.[0];
      if (!r?.lonlat || !(i.score?.time_total > 0)) continue;
      const [lon, lat] = r.lonlat.split(',').map(Number);
      const place = { site: bare(i.description), type: r.type, confidence: Math.min(100, Math.round(i.score.time_total / 10)) };
      if (!osm.has(r.modern_basis_id)) Object.assign(place, { lat: +lat.toFixed(5), lon: +lon.toFixed(5) }); // OSM points are ODbL, so they stay out
      found.push(place);
    }
    found.sort((a, b) => b.confidence - a.confidence);
    const link = j.linked_data?.s3b25cf?.id;
    const refs = (j.verses ?? []).map((v) => dotted(v.osis)).filter((r) => kjv.has(r));
    const name = j.friendly_id.replace(/ \d+$/, '');
    let e = match(link, [name, ...Object.keys(j.translation_name_counts ?? {})], refs);
    if (!e) {
      e = { id: `${name}@openbible.${j.id}`, kind: 'place', name, names: new Set([name]), refs: new Set(), strongs: new Set(), brief: j.types?.join(', ') ?? '', about: '', rel: [] };
      ent.set(e.id, e);
    }
    for (const n of Object.keys(j.translation_name_counts ?? {})) e.names.add(n);
    for (const r of refs) e.refs.add(r);
    if (found.length && !e.sites) { e.sites = found.slice(0, 3); withSite++; }
  }
  const a = db.prepare('INSERT INTO entity VALUES (?,?,?,?,?,?,?,?)'), b = db.prepare('INSERT OR IGNORE INTO entity_name VALUES (?,?)'), c = db.prepare('INSERT OR IGNORE INTO entity_ref VALUES (?,?)');
  const kinds = {};
  for (const e of ent.values()) {
    kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
    a.run(e.id, e.kind, e.name, e.brief, e.about, e.rel.join('; '), [...e.strongs].filter(Boolean).join(' '), e.sites ? JSON.stringify(e.sites) : null);
    for (const n of e.names) if (norm(n)) b.run(norm(n), e.id);
    for (const r of e.refs) c.run(r, e.id);
  }
  report.entities = { ...kinds, placesWithSites: withSite, osmPointsLeftOut: osm.size };
}

db.exec("COMMIT; INSERT INTO verse_fts(verse_fts) VALUES('optimize'); ANALYZE; VACUUM;");
db.close();
const raw = fs.readFileSync(out);
const packed = zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_LGWIN]: 24, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
fs.writeFileSync(`${out}.br`, packed);
fs.rmSync(out);
report.size = { rawMB: +(raw.length / 1e6).toFixed(1), packedMB: +(packed.length / 1e6).toFixed(1) };
console.log(JSON.stringify(report, null, 1), `books: ${BOOKS.length}`);
