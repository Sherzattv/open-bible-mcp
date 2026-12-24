// Where every byte of data comes from. `npm run build:data` downloads these files into .cache/.
const STEP = 'https://raw.githubusercontent.com/STEPBible/STEPBible-Data/5de0a47f35f0fc13dfe1430d104e5db8a4285f9c/';
const LEX = 'https://raw.githubusercontent.com/openscriptures/HebrewLexicon/master/';
const GEO = 'https://raw.githubusercontent.com/openbibleinfo/Bible-Geocoding-Data/7eb18a5ee62f27b9b93bd6689ea272d76dd23b8f/data/';
const step = (path) => STEP + encodeURIComponent(path).replaceAll('%2F', '/');
const ot = (part) => step(`Translators Amalgamated OT+NT/TAHOT ${part} - Translators Amalgamated Hebrew OT - STEPBible.org CC BY.txt`);
const nt = (part) => step(`Translators Amalgamated OT+NT/TAGNT ${part} - Translators Amalgamated Greek NT - STEPBible.org CC-BY.txt`);

export const TRANSLATIONS = [
  { code: 'KJV', id: 'eng-kjv2006', lang: 'en', title: 'King James Version (1769 text)', numbering: 'kjv' },
  { code: 'WEB', id: 'engwebp', lang: 'en', title: 'World English Bible (updated edition)', numbering: 'kjv' },
  { code: 'BSB', id: 'engbsb', lang: 'en', title: 'Berean Standard Bible', numbering: 'kjv' },
  { code: 'SYN', id: 'russyn', lang: 'ru', title: 'Синодальный перевод (Russian Synodal, 1876)', numbering: 'synodal' },
];

export const FILES = {
  'tahot1.txt': ot('Gen-Deu'), 'tahot2.txt': ot('Jos-Est'), 'tahot3.txt': ot('Job-Sng'), 'tahot4.txt': ot('Isa-Mal'),
  'tagnt1.txt': nt('Mat-Jhn'), 'tagnt2.txt': nt('Act-Rev'),
  'tbesg.txt': step('Lexicons/TBESG - Translators Brief lexicon of Extended Strongs for Greek - STEPBible.org CC BY.txt'),
  'tegmc.txt': step('Morphology codes/TEGMC - Translators Expansion of Greek Morphhology Codes - STEPBible.org CC BY.txt'),
  'tehmc.txt': step('Morphology codes/TEHMC - Translators Expansion of Hebrew Morphology Codes - STEPBible.org CC BY.txt'),
  'tipnr.txt': step('Proper Nouns/TIPNR - Translators Individualised Proper Names with all References - STEPBible.org CC BY.txt'),
  'tvtms.txt': step('Versification/TVTMS - Translators Versification Traditions with Methodology for Standardisation for Eng+Heb+Lat+Grk+Others - STEPBible.org CC BY.txt'),
  'HebrewStrong.xml': `${LEX}HebrewStrong.xml`,
  'LexicalIndex.xml': `${LEX}LexicalIndex.xml`,
  'BrownDriverBriggs.xml': `${LEX}BrownDriverBriggs.xml`,
  'strongsgreek.xml': 'https://raw.githubusercontent.com/openscriptures/strongs/master/greek/StrongsGreekDictionaryXML_1.4/strongsgreek.xml',
  'ancient.jsonl': `${GEO}ancient.jsonl`,
  'modern.jsonl': `${GEO}modern.jsonl`,
  'xref.zip': 'https://a.openbible.info/data/cross-references.zip',
  ...Object.fromEntries(TRANSLATIONS.map((t) => [`${t.id}.zip`, `https://ebible.org/Scriptures/${t.id}_vpl.zip`])),
};
