# Data licences

The MIT licence covers the code only. The data in `data/bible.sqlite.br` comes from the sources below. All of it may be copied, changed and used commercially. The CC BY parts require credit: keep this file, or repeat its credits, wherever you pass the data on.

| Data | Source | Licence |
|---|---|---|
| King James Version, 1769 text (KJV) | [eBible.org](https://ebible.org/details.php?id=eng-kjv2006), CrossWire Bible Society | Public domain. In the United Kingdom, printing the KJV needs permission under letters patent |
| World English Bible, updated edition (WEB) | [eBible.org](https://ebible.org/details.php?id=engwebp) | Public domain |
| Berean Standard Bible (BSB) | [eBible.org](https://ebible.org/details.php?id=engbsb), BSB Publishing | Public domain |
| Russian Synodal Bible, 1876 (SYN) | [eBible.org](https://ebible.org/details.php?id=russyn) | Public domain |
| Hebrew and Greek text with tags (TAHOT, TAGNT), grammar codes (TEHMC, TEGMC), Greek lexicon (TBESG, from Abbott-Smith), proper names (TIPNR), verse numbering (TVTMS) | [STEPBible.org](https://www.stepbible.org), Tyndale House, Cambridge: [STEPBible-Data](https://github.com/STEPBible/STEPBible-Data) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Strong's Hebrew dictionary, Brown-Driver-Briggs outline | [Open Scriptures Hebrew Bible Project](https://github.com/openscriptures/HebrewLexicon) | CC BY 4.0; the original books are in the public domain |
| Strong's Greek dictionary | Ulrik Petersen's XML edition, from [openscriptures/strongs](https://github.com/openscriptures/strongs) | Public domain |
| Cross-references | [OpenBible.info](https://www.openbible.info/labs/cross-references/), mostly from the Treasury of Scripture Knowledge | CC BY 4.0 |
| Place locations | [OpenBible.info Bible Geocoding Data](https://github.com/openbibleinfo/Bible-Geocoding-Data) | CC BY 4.0 |

## What we changed

- All sources are converted into one SQLite database. The original files are not redistributed here; get them, and any corrections, from the links above.
- Strong's numbers lose their STEPBible suffix (`H0430G` becomes `H430`).
- Paragraph marks (¶) are removed. Accented Greek letters use one Unicode form.
- Verse numbers are aligned to the KJV with TVTMS. A few places are corrected by hand; they are listed in `scripts/versification.js`.
- TIPNR names and OpenBible places are joined when they share a name and most of their verses.

## What we left out, and why

- **STEPBible's Hebrew lexicon (TBESH).** Its definitions come from the Online Bible, whose permission is needed. We use the Open Scriptures lexicon instead.
- **51 place coordinates taken from OpenStreetMap.** They are under the ODbL, which has share-alike terms. Those places are listed without coordinates.
- **Modern translations under copyright** (NIV, ESV, NASB, the Russian RBO and NRP, and others). Please do not send pull requests that add them.

Found a problem with rights or credit? Open an issue and we will fix it.
