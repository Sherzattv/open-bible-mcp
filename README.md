# Open Bible MCP

[Русская версия](README.ru.md)

An [MCP](https://modelcontextprotocol.io) server that gives AI agents the Bible to read, search and study. It has the text, the Hebrew and Greek behind it, Strong's lexicon, cross-references, people and places.

- **Works offline.** No API key, no account, no network calls. All data ships with the package.
- **Open data only.** Every source is public domain or CC BY 4.0. See [DATA-LICENSES.md](DATA-LICENSES.md).
- **English and Russian.** The Synodal Bible numbers many verses differently, for example Psalm 23 is its Psalm 22. The server converts the numbers for you.

## Install

You need [Node.js](https://nodejs.org) 22.16 or newer.

**Claude Code**

```bash
claude mcp add open-bible -- npx -y github:Sherzattv/open-bible-mcp
```

**Claude Desktop, Cursor and other clients** — add this to the client's MCP settings:

```json
{
  "mcpServers": {
    "open-bible": {
      "command": "npx",
      "args": ["-y", "github:Sherzattv/open-bible-mcp"]
    }
  }
}
```

The download is about 25 MB. The first start unpacks a 90 MB database into your cache folder (`~/.cache/open-bible-mcp`, or `%LOCALAPPDATA%\open-bible-mcp` on Windows). Set `OPEN_BIBLE_MCP_CACHE` to use another folder.

## Try asking

- "Compare John 1:1-5 in the KJV and the BSB, then show me the Greek."
- "Where does Paul use the word *grace* in Romans?"
- "What does *hesed* mean, and how is it used in the Psalms?"
- "Which verses are closest to Isaiah 53:5?"
- "Which Mary is this in John 20:1?"
- "Найди в Новом Завете стихи о надежде, в Синодальном переводе."

## Tools

| Tool | What it does |
|---|---|
| `read_passage` | Exact text of verses, chapters or several passages, in up to four translations side by side |
| `search_bible` | Finds words in any grammatical form: in the whole Bible, a testament, a group of books, a book, a chapter or a range of verses |
| `get_original_text` | Hebrew or Greek word by word: transliteration, gloss, Strong's number, grammar |
| `look_up_word` | Lexicon entry by Strong's number, Hebrew or Greek word, transliteration or English meaning |
| `find_word_uses` | Every verse that uses a Strong's number, with the form used there |
| `get_cross_references` | Related verses with their text, the closest first |
| `find_people_and_places` | Who or what a name is: family, verses, likely modern location with coordinates |
| `convert_reference` | What a reference is called in each translation |
| `list_translations` | Translations, sources and licences |

References can be written as `John 3:16-18`, `Ps 23`, `1Cor.13.4-7`, `Rom 8:28,31; Eph 2` or `Ин 3:16`. English book names use KJV numbers and Russian ones Synodal numbers; the `numbering` argument overrides this.

## What is inside

| Data | Size |
|---|---|
| Translations: KJV, WEB, BSB (English), SYN (Russian Synodal) | 4 × about 31,100 verses |
| Tagged Hebrew and Greek words | 447,743 |
| Lexicon entries | 19,521 |
| Cross-references | 344,794 |
| People, places and other names | 4,345 |

## Limits

- Search compares words, not meaning. Try synonyms.
- Only the 66 books. No Apocrypha yet.
- Lexicon definitions and names are in English.
- Strong's dictionary is from the 1890s and the lexicons are brief. They are a start for word study, not the last word.
- Locations of ancient places are scholarly guesses. Each one comes with a confidence figure.

## Development

```bash
npm install
npm test
npm run build:data   # downloads the sources and rebuilds data/bible.sqlite.br; needs `unzip`
```

Bug reports and corrections are welcome. To propose a new translation or data set, link to its licence: it must allow free redistribution, including commercial use.

## Credits

This server stands on the work of [STEPBible.org](https://www.stepbible.org) and Tyndale House, [eBible.org](https://ebible.org), [OpenBible.info](https://www.openbible.info), the [Open Scriptures Hebrew Bible Project](https://github.com/openscriptures) and the Berean Bible team.

The code is under the [MIT licence](LICENSE). The data has its own terms: [DATA-LICENSES.md](DATA-LICENSES.md).
