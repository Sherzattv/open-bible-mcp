// Queries. Everything about the original languages, links and names is stored under KJV verse numbers;
// a translation's own numbers are turned into KJV numbers, and back, through the "align" table.
import { BOOKS } from './books.js';
import { UserError, format, formatList, numberingOf, parseReference, parseScope } from './reference.js';
import { stems, words } from './stem.js';

const VERSE_LIMIT = 200;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function createBible(db) {
  const translations = new Map(db.all('SELECT * FROM translation').map((t) => [t.code, t]));

  const translation = (code) => {
    const t = translations.get(code.trim().toUpperCase());
    if (!t) throw new UserError(`Unknown translation "${code}". Available: ${[...translations.keys()].join(', ')}.`);
    return t;
  };

  // The translation that defines each numbering; it is read by its own numbers, so none of its verses can be lost.
  const HOME = { kjv: 'KJV', synodal: 'SYN' };

  /** Ranges in some numbering → sorted KJV refs that exist. */
  function toKjv(ranges, numbering) {
    const tr = HOME[numbering];
    const out = new Set();
    for (const { from, to } of ranges) {
      for (const r of db.all('SELECT DISTINCT kjv FROM align WHERE tr = ? AND ref BETWEEN ? AND ?', tr, from, to)) out.add(r.kjv);
      // reading a psalm from its first verse includes the title
      if (tr === 'KJV') for (let c = from - (from % 1000); c <= to; c += 1000) if (Math.floor(c / 1e6) === 19 && from <= c + 1 && to > c + 1) out.add(c);
    }
    return [...out].sort((a, b) => a - b);
  }

  const readRanges = (code, ranges) => {
    const found = new Map();
    for (const { from, to } of ranges) for (const v of db.all('SELECT ref, text FROM verse WHERE tr = ? AND ref BETWEEN ? AND ?', code, from, to)) found.set(v.ref, v);
    return [...found.values()];
  };

  function resolve(reference, numbering) {
    const scheme = numberingOf(reference, numbering);
    const ranges = parseReference(reference);
    const kjv = toKjv(ranges, scheme);
    if (!kjv.length) {
      // a few Synodal verses come from the Septuagint and have no KJV number, e.g. Proverbs 13:14
      const own = readRanges(HOME[scheme], ranges).length;
      throw new UserError(own ? `${reference} exists only in ${HOME[scheme]}; use read_passage with that translation.` : `No such verse: ${reference} (${scheme} numbering).`);
    }
    return { scheme, ranges, kjv };
  }

  /** Verses of one translation that correspond to KJV refs, in order. */
  function versesOf(code, kjv) {
    const refs = new Map();
    for (const k of kjv) for (const r of db.all('SELECT ref FROM align WHERE tr = ? AND kjv = ?', code, k)) refs.set(r.ref, true);
    return [...refs.keys()].sort((a, b) => a - b).map((ref) => db.get('SELECT ref, text FROM verse WHERE tr = ? AND ref = ?', code, ref));
  }

  const oneText = (code, kjv) => versesOf(code, kjv).map((v) => v.text).join(' ');
  const naming = (code) => (translation(code).lang === 'ru' ? 'ru' : 'en');

  function passage({ reference, translations: codes, numbering }) {
    const list = [...new Set(codes)].map(translation);
    const scheme = numberingOf(reference, numbering);
    const ranges = parseReference(reference);
    const kjv = toKjv(ranges, scheme);
    if (!kjv.length && !readRanges(HOME[scheme], ranges).length) throw new UserError(`No such verse: ${reference} (${scheme} numbering).`);
    const out = [];
    for (const t of list) {
      const verses = t.code === HOME[scheme] ? readRanges(t.code, ranges) : versesOf(t.code, kjv);
      const shown = verses.slice(0, VERSE_LIMIT);
      const head = `## ${t.title} [${t.code}] — ${shown.length ? formatList(shown.map((v) => v.ref), naming(t.code)) : 'no matching verses'}`;
      const body = [];
      let chapter = 0;
      const several = new Set(shown.map((v) => Math.floor(v.ref / 1000))).size > 1;
      for (const v of shown) {
        const c = Math.floor(v.ref / 1000);
        if (several && c !== chapter) body.push(`\n${format(v.ref, naming(t.code)).replace(/:.*$/, '')}`);
        chapter = c;
        body.push(`${v.ref % 1000} ${v.text}`);
      }
      if (!shown.length) body.push('This translation does not have these verses (the manuscripts it follows leave them out).');
      if (verses.length > shown.length) body.push(`\n(Cut at ${VERSE_LIMIT} verses of ${verses.length}. Ask for a smaller passage to read the rest, starting at ${format(verses[VERSE_LIMIT].ref, naming(t.code))}.)`);
      out.push(`${head}\n${body.join('\n')}`);
    }
    return out.join('\n\n');
  }

  function search({ query, translation: code, scope, match, order, limit, offset }) {
    const t = translation(code);
    const list = stems(query, t.lang);
    if (!list.length) throw new UserError('The query has no words to search for.');
    const quoted = list.map((s) => `"${s}"`);
    const fts = match === 'phrase' ? `"${list.join(' ')}"` : quoted.join(match === 'any' ? ' OR ' : ' AND ');
    let where = 'verse_fts MATCH ? AND v.tr = ?';
    const args = [fts, t.code];
    if (scope) {
      let ranges = parseScope(scope);
      const scheme = numberingOf(scope, 'auto');
      if (scheme !== t.numbering && /\d/.test(scope)) {
        const refs = toKjv(ranges, scheme).flatMap((k) => db.all('SELECT ref FROM align WHERE tr = ? AND kjv = ?', t.code, k).map((r) => r.ref));
        ranges = [];
        for (const r of [...new Set(refs)].sort((a, b) => a - b)) { const l = ranges.at(-1); if (l && r === l.to + 1) l.to = r; else ranges.push({ from: r, to: r }); }
      }
      if (!ranges.length) throw new UserError(`Nothing in ${t.code} matches the scope "${scope}".`);
      where += ` AND EXISTS (SELECT 1 FROM json_each(?) s WHERE v.ref BETWEEN json_extract(s.value, '$.from') AND json_extract(s.value, '$.to'))`;
      args.push(JSON.stringify(ranges));
    }
    const from = 'FROM verse_fts JOIN verse v ON v.id = verse_fts.rowid WHERE';
    const books = db.all(`SELECT v.ref / 1000000 AS book, count(*) AS c ${from} ${where} GROUP BY 1 ORDER BY 1`, ...args);
    const total = books.reduce((s, b) => s + b.c, 0);
    const title = `"${query}" in ${t.code}${scope ? `, ${scope}` : ''} (${{ all: 'all words', any: 'any word', phrase: 'exact order of words' }[match]})`;
    if (!total) {
      const hint = match === 'phrase' ? 'Try match "all".' : match === 'all' && list.length > 1 ? 'Try match "any" or fewer words.' : 'Try a synonym: search compares words, not meaning.';
      return `No verses found for ${title}. ${hint}${t.lang === 'ru' && !/[а-я]/i.test(query) ? ' This translation is in Russian.' : t.lang === 'en' && /[а-я]/i.test(query) ? ' This translation is in English; for Russian words use SYN.' : ''}`;
    }
    const rows = db.all(`SELECT v.ref, v.text ${from} ${where} ORDER BY ${order === 'canonical' ? '' : 'bm25(verse_fts), '}v.ref LIMIT ? OFFSET ?`, ...args, limit, offset);
    const lang = naming(t.code);
    const per = books.map((b) => `${lang === 'ru' ? BOOKS[b.book - 1].ru : BOOKS[b.book - 1].en} ${b.c}`).join(', ');
    const next = offset + rows.length < total ? `\n\nMore: offset ${offset + rows.length}.` : '';
    return `${plural(total, 'verse')} for ${title}. Showing ${rows.length ? `${offset + 1}-${offset + rows.length}` : 'none'}.\nBy book: ${per}\n\n${rows.map((r) => `${format(r.ref, lang)} — ${r.text}`).join('\n')}${next}`;
  }

  const meaning = (code) => code.split(' + ').map((c) => db.get('SELECT meaning FROM morph WHERE code = ?', c)?.meaning ?? c).join(' + ');

  function original({ reference, numbering, morphology }) {
    const { kjv } = resolve(reference, numbering);
    if (kjv.length > 30) throw new UserError(`That is ${kjv.length} verses. Ask for at most 30 at a time.`);
    return kjv.map((k) => {
      const list = db.all('SELECT * FROM word WHERE kjv = ? ORDER BY n', k);
      if (!list.length) return null;
      const greek = k >= 40_000_000;
      const lines = list.map((w) => {
        const only = greek && !/n/i.test(w.editions) ? ' [not in the critical text (Nestle-Aland)]' : greek && !/k/i.test(w.editions) ? ' [not in the Textus Receptus]' : '';
        return `${w.n}. ${w.text} (${w.translit}) — ${w.gloss} — ${w.strongs || '-'}${morphology ? ` — ${meaning(w.morph)}` : ''}${only}`;
      });
      return `## ${format(k)}${k % 1000 ? ` — ${oneText('BSB', [k]) || oneText('KJV', [k])}` : ''}\n${list.map((w) => w.text).join(' ')}\n${lines.join('\n')}`;
    }).filter(Boolean).join('\n\n');
  }

  const strongId = (s) => { const m = /^\s*([GH])\s*0*(\d+)[a-z]?\s*$/i.exec(s); return m ? m[1].toUpperCase() + +m[2] : undefined; };
  // "hesed", "chesed" and Strong's own "cheçed" must meet, so spelling differences between transliterations are dropped
  const plain = (s) => s.toLowerCase().replace(/[ʼʻ]/g, '').replace(/ç/g, 's').replace(/([ûuôo])w/g, '$1').replace(/([îiêe])y(?![aeiouâêîôû])/g, '$1')
    .normalize('NFKD').replace(/[\u0300-\u036f\u0591-\u05c7]/g, '').replace(/ς/g, 'σ').replace(/[^\p{L}\p{N}]/gu, '')
    .replace(/kh|ch/g, 'h').replace(/ts|tz/g, 'z').replace(/th/g, 't').replace(/ph/g, 'f').replace(/[qc]/g, 'k').replace(/[wv]/g, 'b').replace(/y$/, 'i');
  const ALIASES = { yahweh: 'H3068', yhwh: 'H3068', jehovah: 'H3068' }; // names Strong spells in his own way
  let lexiconIndex;

  function findStrong(query, limit) {
    const id = strongId(query) ?? ALIASES[query.trim().toLowerCase()];
    if (id) return [{ id }];
    lexiconIndex ??= db.all('SELECT strong, lemma, translit, pron, gloss, definition, kjv_usage FROM lexicon').map((e) => ({
      strong: e.strong, forms: [e.lemma, e.translit, e.pron].map(plain), gloss: words(e.gloss), rest: words(`${e.definition} ${e.kjv_usage}`),
      uses: db.get('SELECT count(*) AS c FROM occurrence WHERE strong = ?', e.strong).c,
    }));
    const q = plain(query), qw = words(query);
    return lexiconIndex.map((e) => {
      let score = 0;
      if (q && e.forms.includes(q)) score = 100;
      else if (qw.length && qw.every((w) => e.gloss.includes(w))) score = 60 - Math.min(e.gloss.length, 20);
      else if (qw.length && qw.every((w) => e.rest.includes(w))) score = 20;
      return { id: e.strong, score: score && score + Math.log2(e.uses + 1), exact: score === 100 };
    }).filter((e) => e.score).sort((a, b) => b.score - a.score).slice(0, limit);
  }

  const entry = (id) => db.get('SELECT * FROM lexicon WHERE strong = ?', id);
  const uses = (id) => db.get('SELECT count(*) AS c, count(DISTINCT kjv) AS v FROM occurrence WHERE strong = ?', id);
  const short = (e) => `${e.strong} ${e.lemma} (${e.translit}) — ${e.gloss || e.definition}`;

  function lexicon({ query, full, limit }) {
    const found = findStrong(query, limit);
    const ids = found.map((e) => e.id);
    if (!ids.length) return `Nothing in the lexicon for "${query}". Give a Strong's number (G26, H2617), a Hebrew or Greek word, its transliteration, or an English meaning.`;
    const others = ids.slice(1).map((id) => `${short(entry(id))} — ${plural(uses(id).c, 'use')}`);
    if (others.length && !found[0].exact) {
      return `${ids.length} entries for "${query}" (best first; ask for one number to see it in full):\n${[`${short(entry(ids[0]))} — ${plural(uses(ids[0]).c, 'use')}`, ...others].join('\n')}`;
    }
    const e = entry(ids[0]);
    if (!e) return `There is no Strong's number ${ids[0]}. Hebrew runs H1-H8674, Greek G1-G5624.`;
    const u = uses(e.strong);
    const glosses = db.all(`SELECT trim(lower(w.gloss), ' ,.;:!?—“”"()') AS g, count(*) AS c FROM occurrence o JOIN word w USING (kjv, n) WHERE o.strong = ? GROUP BY 1 ORDER BY 2 DESC LIMIT 10`, e.strong);
    const hebrew = e.strong[0] === 'H';
    const article = full || e.article.length < 1500 ? e.article : `${e.article.slice(0, 1500)}… (cut; ask with full = true)`;
    return [
      `# ${short(e)}`,
      e.pron && `Pronounced: ${e.pron}`,
      u.c ? `${plural(u.c, 'use')} in ${plural(u.v, 'verse')}. In context: ${glosses.map((g) => `${g.g} ${g.c}`).join(', ')}` : 'The tagged text never uses this number: it files this form under its base word, usually named in "Origin".',
      e.origin && `Origin: ${e.origin}`,
      e.definition && `Strong's definition: ${e.definition}`,
      e.kjv_usage && `KJV translates it as: ${e.kjv_usage}`,
      article && `${hebrew ? 'Brown-Driver-Briggs outline' : 'Abbott-Smith'}:\n${article}`,
      others.length && `\nAlso matching "${query}":\n${others.join('\n')}`,
    ].filter(Boolean).join('\n');
  }

  function concordance({ strong, scope, translation: code, limit, offset }) {
    const id = strongId(strong);
    if (!id) throw new UserError(`"${strong}" is not a Strong's number. Find it first with look_up_word.`);
    const e = entry(id);
    if (!e) throw new UserError(`There is no Strong's number ${id}.`);
    const t = translation(code);
    let rows = db.all('SELECT kjv, count(*) AS c FROM occurrence WHERE strong = ? GROUP BY kjv ORDER BY kjv', id);
    if (scope) {
      const ranges = parseScope(scope);
      if (/\d/.test(scope) && numberingOf(scope, 'auto') === 'synodal') { const set = new Set(toKjv(ranges, 'synodal')); rows = rows.filter((r) => set.has(r.kjv)); }
      else rows = rows.filter((r) => ranges.some((s) => r.kjv >= s.from && r.kjv <= s.to));
    }
    if (!rows.length) return `${short(e)}\nNo verses${scope ? ` in ${scope}` : ''}.`;
    const books = new Map();
    for (const r of rows) { const b = Math.floor(r.kjv / 1e6); books.set(b, (books.get(b) ?? 0) + r.c); }
    const page = rows.slice(offset, offset + limit);
    const lines = page.map((r) => {
      const w = db.all('SELECT w.text, w.gloss FROM occurrence o JOIN word w USING (kjv, n) WHERE o.strong = ? AND o.kjv = ?', id, r.kjv);
      const own = versesOf(t.code, [r.kjv]);
      const where = own.length && own[0].ref !== r.kjv ? ` (${formatList(own.map((v) => v.ref), naming(t.code))})` : '';
      return `${format(r.kjv)}${where} — ${w.map((x) => `${x.text} "${x.gloss}"`).join(', ')} — ${own.map((v) => v.text).join(' ') || '(not in this translation)'}`;
    });
    return `${short(e)}\n${plural(rows.reduce((s, r) => s + r.c, 0), 'use')} in ${plural(rows.length, 'verse')}${scope ? ` (${scope})` : ''}. Showing ${page.length ? `${offset + 1}-${offset + page.length}` : 'none'}.\nBy book: ${[...books].map(([b, c]) => `${BOOKS[b - 1].en} ${c}`).join(', ')}\n\n${lines.join('\n')}${offset + page.length < rows.length ? `\n\nMore: offset ${offset + page.length}.` : ''}`;
  }

  function crossReferences({ reference, numbering, translation: code, limit, min_votes: min }) {
    const { kjv } = resolve(reference, numbering);
    const t = translation(code);
    const best = new Map();
    for (const k of kjv) {
      for (const x of db.all('SELECT * FROM xref WHERE kjv = ? AND votes >= ?', k, min)) {
        const key = `${x.target}-${x.target_end}`;
        const old = best.get(key);
        if (old) { old.votes += x.votes; old.from.push(k); } else best.set(key, { ...x, from: [k] });
      }
    }
    const inside = new Set(kjv);
    const list = [...best.values()].filter((x) => !inside.has(x.target)).sort((a, b) => b.votes - a.votes);
    if (!list.length) return `No cross-references for ${formatList(kjv)}.`;
    const lines = list.slice(0, limit).map((x) => {
      const target = toKjv([{ from: x.target, to: x.target_end }], 'kjv').filter((r) => r % 1000);
      const own = versesOf(t.code, target.slice(0, 6));
      const name = formatList(target);
      const where = own.length && own[0].ref !== target[0] ? ` (${formatList(own.map((v) => v.ref), naming(t.code))})` : '';
      return `${name}${where} [${x.votes}${kjv.length > 1 ? `, from ${formatList(x.from)}` : ''}] ${own.map((v) => v.text).join(' ')}${target.length > 6 ? ' …' : ''}`;
    });
    return `${list.length} cross-references for ${formatList(kjv)}; showing ${lines.length}. The number in brackets is reader votes: higher means a closer link.\n\n${lines.join('\n')}`;
  }

  function names({ name, reference, numbering }) {
    if (!name === !reference) throw new UserError('Give either a name or a reference.');
    const refsOf = (id) => db.all('SELECT kjv FROM entity_ref WHERE id = ? ORDER BY kjv', id).map((r) => r.kjv);
    const show = (e, brief) => {
      const refs = refsOf(e.id);
      const sites = e.sites ? JSON.parse(e.sites) : [];
      const where = sites.map((s) => `${s.site} (${s.type}${s.lat === undefined ? '' : `, ${s.lat}, ${s.lon}`}, confidence ${s.confidence}%)`).join('; ');
      return [
        `### ${e.name} — ${e.kind}${e.brief ? `: ${e.brief}` : ''}`,
        !brief && e.about && e.about !== e.brief && e.about,
        e.relations && `Relations: ${e.relations}`,
        where && `Where: ${where}`,
        e.strongs && `Strong's: ${e.strongs}`,
        refs.length && `Named in ${plural(refs.length, 'verse')}: ${formatList(refs.slice(0, 40))}${refs.length > 40 ? ' …' : ''}`,
      ].filter(Boolean).join('\n');
    };
    if (reference) {
      const { kjv } = resolve(reference, numbering);
      const found = db.all('SELECT DISTINCT e.* FROM entity_ref r JOIN entity e ON e.id = r.id WHERE r.kjv IN (SELECT value FROM json_each(?)) ORDER BY e.kind, e.name', JSON.stringify(kjv));
      return found.length ? `People and places in ${formatList(kjv)}:\n\n${found.slice(0, 40).map((e) => show(e, true)).join('\n\n')}` : `No people or places are named in ${formatList(kjv)}.`;
    }
    const key = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    if (/[а-яё]/i.test(name)) throw new UserError('Names are stored in English. Translate the name (for example "Вифлеем" → "Bethlehem") or pass a reference instead.');
    let found = db.all('SELECT DISTINCT e.* FROM entity_name n JOIN entity e ON e.id = n.id WHERE n.name = ?', key);
    if (!found.length && key.length > 2) found = db.all('SELECT DISTINCT e.* FROM entity_name n JOIN entity e ON e.id = n.id WHERE n.name GLOB ? LIMIT 15', `${key}*`);
    if (!found.length) return `No person or place called "${name}".`;
    const sorted = found.map((e) => [e, db.get('SELECT count(*) AS c FROM entity_ref WHERE id = ?', e.id).c]).sort((a, b) => b[1] - a[1]).map(([e]) => e);
    return `${sorted.length > 1 ? `${sorted.length} matches for "${name}", the most often named first${sorted.length > 15 ? '; showing 15' : ''}:\n\n` : ''}${sorted.slice(0, 15).map((e) => show(e, sorted.length > 5)).join('\n\n')}`;
  }

  function convert({ reference, numbering }) {
    const { scheme, kjv } = resolve(reference, numbering);
    const lines = [...translations.values()].map((t) => {
      const v = versesOf(t.code, kjv);
      return `${t.code}: ${v.length ? formatList(v.map((x) => x.ref), naming(t.code)) : 'does not have this verse'}`;
    });
    return `${reference} read as ${scheme} numbering.\n${lines.join('\n')}`;
  }

  return { translations, passage, search, original, lexicon, concordance, crossReferences, names, convert };
}
