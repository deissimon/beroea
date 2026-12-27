# Beroea

Free Bible study for German and English, with the Greek and Hebrew behind every word. It works offline, needs no account and keeps your notes on your device.

*“They received the word with all readiness of mind, and searched the scriptures daily, whether those things were so.”* (Acts 17:11, about the people of Beroea)

> Status: early. It has not been released yet.

## What it does

- **Ten translations** (Luther 1912, Elberfelder 1905, Kautzsch/Weizsäcker, Albrecht's New Testament of 1926 with his notes; BSB, KJV, WEB, ASV, YLT, Darby) plus the Hebrew and Greek texts, the Septuagint and the Vulgate, up to five side by side.
- **Click any word** to see the original word, how it is translated elsewhere, every place it occurs, and its lexicon entry.
- **Hover a word** and the same original word lights up in every open translation.
- **Search** by word, "phrase", `either | or`, `-not`, `begin*`, `love ~5 God` (nearness), `G26` (Strong's number), `G25@V-A*` (with grammar), `in:nt`.
- **Passage guide** with key words, 341,000 cross-references, 14 commentaries, people and places.
- **Map** of the biblical world, six dictionaries and topical works, reading plans, highlights, notes and sermons.
- **Several devices**: share your notes through any folder you already sync (Nextcloud, Dropbox, Syncthing). Edits made on two devices at once are both kept.

## Compared with Logos

An honest comparison, because the two are not the same kind of thing.

| | Beroea | Logos |
|---|---|---|
| Price | free, MIT licence | subscription, from about $10 a month, plus books |
| Account | none | required |
| Offline | everything, after one download | depends on platform and what was downloaded |
| German translations linked to the original | four | not compared |
| Library | 14 commentaries, 6 reference works, LSJ; all old enough to be free or openly licensed | very large, including current scholarship |
| Modern translations (Luther 2017, ESV, NIV …) | no, they are under copyright | yes |
| Syntax search, critical apparatus | no | yes |
| Sync between devices | through a folder of your own, no account | yes, through your Logos account |
| Phone app | web app only | yes |

If you need current commentaries or the apparatus, Logos is the better tool.

## Known limits

- Luther 1912, BSB and KJV are linked to the original by hand or from published tables. **The other seven are linked by a program** (`tools/align.mjs`). Tested by hiding known links and computing them again: on the KJV about 93% agreed with the published ones where both had one, on Luther 1912 about 87% (without the help of a second German translation, which the Elberfelder and Kautzsch/Weizsäcker do get). The seven translations themselves have no published links to test against. The app marks them as “linked automatically”.
- The Septuagint and Vulgate are renumbered to the King James verse numbers with STEPBible's table; the number of the edition is shown beside each moved verse. Additions without a counterpart (Psalm 151, Daniel 13–14, the additions to Esther in the Vulgate) and the apocryphal books are not included. 81% of the Septuagint's words are linked to a Greek headword, by comparing word forms with the New Testament.
- The sync file is not encrypted. In browsers, sync needs Chrome or Edge on a computer.
- Commentaries are almost all in English; only two are German.
- The web version downloads 122 MB at first start, and 188 MB more for the library if you want it.
- The web version can be open in one tab at a time.

## Build it

Needs Node 24 or later, `unzip`, and Rust for the desktop app.

```sh
npm install
npm run data:fetch   # downloads the sources, about 700 MB
npm run data:build   # builds the databases, about a minute
npm run data:web     # packs them for the browser (not needed for the desktop app)
npm run dev          # http://localhost:1446
npm run tauri build  # desktop app
npm test             # data and reference tests
npm run test:ui      # browser tests
```

## Licence

The code is under the [MIT licence](LICENSE). The texts have their own terms, see [SOURCES.md](SOURCES.md).
