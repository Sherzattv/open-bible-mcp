import fs from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { GROUP_NAMES, UserError } from './reference.js';

const root = path.join(import.meta.dirname, '..');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

const INSTRUCTIONS = `Open Bible data, offline: public-domain translations (KJV, WEB, BSB in English; SYN, the Russian Synodal), the Hebrew and Greek text word by word, Strong's lexicon, cross-references, people and places.
Quote Scripture only from read_passage, word for word, with the reference and translation code. Do not quote from memory.
Verse numbers differ between traditions: Psalm 23 in English Bibles is Psalm 22 in the Synodal one. References with English book names use KJV numbers, with Russian book names Synodal numbers; the "numbering" argument overrides this. Each translation is shown under its own numbers.
search_bible compares words (any grammatical form), not meaning: try synonyms. To study a word: get_original_text or look_up_word gives the Strong's number, find_word_uses lists every use.
If something is not in the results, say so; never invent verses, Strong's numbers or definitions.`;

const reference = z.string().min(1).max(300).describe('Bible reference, e.g. "John 3:16-18", "Ps 23", "1Cor.13.4-7", "Rom 8:28,31; Eph 2", "Ин 3:16"');
const numbering = z.enum(['auto', 'kjv', 'synodal']).default('auto').describe('Verse numbering of the reference. auto: Synodal for Russian book names, KJV otherwise');
const code = (def) => z.string().default(def).describe('Translation code: KJV, WEB, BSB (English) or SYN (Russian)');
const scope = z.string().max(300).optional().describe(`Where to look: "OT", "NT", a group (${GROUP_NAMES.filter((g) => !['ot', 'nt', 'old testament', 'new testament'].includes(g)).join(', ')}), books ("Romans; Galatians", "Genesis-Joshua"), a chapter ("John 3") or verses ("Matt 5:1-12"). Default: the whole Bible`);
const limit = (def, max) => z.number().int().min(1).max(max).default(def);
const offset = z.number().int().min(0).default(0).describe('Skip this many results, to page through');

const TOOLS = (bible) => [
  ['list_translations', 'List translations', 'Lists the Bible translations and data sets, with their numbering, source and licence.', z.object({}),
    () => `${[...bible.translations.values()].map((t) => `${t.code} — ${t.title}; ${t.lang}; ${t.numbering} numbering; public domain; ${t.source}`).join('\n')}\n\nHebrew and Greek text, morphology, Greek lexicon, proper names: STEPBible.org, CC BY 4.0\nHebrew lexicon: Open Scriptures Hebrew Bible Project, CC BY 4.0\nCross-references and place locations: OpenBible.info, CC BY 4.0\nStrong's dictionaries: public domain`],
  ['read_passage', 'Read a passage', 'Returns the exact text of verses, chapters or several passages, in one or more translations side by side. Handles different verse numbering between translations. Up to 200 verses per translation.',
    z.object({ reference, translations: z.array(z.string()).min(1).max(4).default(['BSB']).describe('Translation codes: KJV, WEB, BSB (English), SYN (Russian)'), numbering }), bible.passage],
  ['search_bible', 'Search the Bible', 'Finds verses by words, in any grammatical form, in the whole Bible or a part of it: a testament, a book, a chapter, a range of verses. Gives the total, the count per book and the verses.',
    z.object({
      query: z.string().min(1).max(200).describe('Words to find, in the language of the translation'), translation: code('BSB'), scope,
      match: z.enum(['all', 'any', 'phrase']).default('all').describe('all: every word in the verse; any: at least one; phrase: the words in this order'),
      order: z.enum(['relevance', 'canonical']).default('relevance').describe('canonical: from Genesis to Revelation'), limit: limit(20, 100), offset,
    }), bible.search],
  ['get_original_text', 'Hebrew or Greek text', 'Shows the Hebrew or Greek of up to 30 verses word by word: the word, transliteration, English gloss, Strong\'s number and, on request, the grammar. Marks Greek words that differ between the critical text and the Textus Receptus.',
    z.object({ reference, numbering, morphology: z.boolean().default(false).describe('Add the grammar of each word') }), bible.original],
  ['look_up_word', 'Look up a word (Strong\'s)', 'Lexicon entry for a Hebrew or Greek word: meaning, origin, how often it is used and how it is translated. Search by Strong\'s number (G26, H2617), the word itself, its transliteration (agape, hesed) or an English meaning (mercy).',
    z.object({ query: z.string().min(1).max(100), full: z.boolean().default(false).describe('Do not shorten a long article'), limit: limit(10, 50) }), bible.lexicon],
  ['find_word_uses', 'Find uses of a Strong\'s number', 'Concordance: every verse where a Hebrew or Greek word is used, by Strong\'s number, with the form used there and the verse text.',
    z.object({ strong: z.string().min(2).max(10).describe('Strong\'s number, e.g. G26 or H2617'), scope, translation: code('BSB'), limit: limit(20, 100), offset }), bible.concordance],
  ['get_cross_references', 'Cross-references', 'Related verses for a verse or passage, with their text, the closest first (from the Treasury of Scripture Knowledge and reader votes).',
    z.object({ reference, numbering, translation: code('BSB'), limit: limit(15, 100), min_votes: z.number().int().default(1).describe('Hide links with fewer votes') }), bible.crossReferences],
  ['find_people_and_places', 'People and places', 'Who or what a biblical name is: which person of that name, family, a place\'s likely modern location with coordinates and confidence, and the verses. Search by English name, or pass a reference to see everyone and every place named there.',
    z.object({ name: z.string().max(60).optional().describe('English name, e.g. "Bethlehem"'), reference: reference.optional(), numbering }), bible.names],
  ['convert_reference', 'Convert verse numbers', 'Shows what a reference is called in each translation, e.g. Psalm 51:1 is Psalm 50:3 in the Russian Synodal Bible.',
    z.object({ reference, numbering }), bible.convert],
];

export function createServer(bible) {
  const server = new McpServer({ name: 'open-bible-mcp', title: 'Open Bible', version }, { instructions: INSTRUCTIONS });
  for (const [name, title, description, inputSchema, run] of TOOLS(bible)) {
    server.registerTool(name, { title, description, inputSchema, annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false } }, async (args) => {
      try {
        return { content: [{ type: 'text', text: run(args) }] };
      } catch (error) {
        if (!(error instanceof UserError)) throw error;
        return { content: [{ type: 'text', text: error.message }], isError: true };
      }
    });
  }
  return server;
}
