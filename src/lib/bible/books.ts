// The 66 books, their names in both interface languages, and every abbreviation people type.
// A verse id ("vid") is book * 1_000_000 + chapter * 1000 + verse. Verse 0 is a psalm title;
// chapter 0 is a book introduction in a commentary. Numbering follows the KJV throughout.
export type Lang = 'de' | 'en';
export interface Book { n: number; code: string; osis: string; en: string; de: string; abEn: string; abDe: string; ch: number; alias: string[] }

const rows = `
1|GEN|Gen|Genesis|1. Mose|Gen|1Mo|50|ge gn 1mos 1mose genesis
2|EXO|Exod|Exodus|2. Mose|Ex|2Mo|40|ex exo 2mos 2mose
3|LEV|Lev|Leviticus|3. Mose|Lev|3Mo|27|le lv 3mos 3mose levitikus
4|NUM|Num|Numbers|4. Mose|Num|4Mo|36|nu nm nb 4mos 4mose numeri
5|DEU|Deut|Deuteronomy|5. Mose|Deut|5Mo|34|de dt dtn 5mos 5mose deu deuteronomium
6|JOS|Josh|Joshua|Josua|Josh|Jos|24|jos
7|JDG|Judg|Judges|Richter|Judg|Ri|21|jdg jg jdgs ri richt
8|RUT|Ruth|Ruth|Rut|Ruth|Rut|4|ru rt rth rut
9|1SA|1Sam|1 Samuel|1. Samuel|1Sam|1Sam|31|1sa 1sm
10|2SA|2Sam|2 Samuel|2. Samuel|2Sam|2Sam|24|2sa 2sm
11|1KI|1Kgs|1 Kings|1. Könige|1Kgs|1Kön|22|1ki 1kin 1kön 1koen 1kö 1kg
12|2KI|2Kgs|2 Kings|2. Könige|2Kgs|2Kön|25|2ki 2kin 2kön 2koen 2kö 2kg
13|1CH|1Chr|1 Chronicles|1. Chronik|1Chr|1Chr|29|1ch 1chron
14|2CH|2Chr|2 Chronicles|2. Chronik|2Chr|2Chr|36|2ch 2chron
15|EZR|Ezra|Ezra|Esra|Ezra|Esr|10|ezr esr
16|NEH|Neh|Nehemiah|Nehemia|Neh|Neh|13|ne
17|EST|Esth|Esther|Ester|Esth|Est|10|es est
18|JOB|Job|Job|Hiob|Job|Hi|42|jb hi hiob ijob
19|PSA|Ps|Psalms|Psalmen|Ps|Ps|150|psa psalm pss pslm
20|PRO|Prov|Proverbs|Sprüche|Prov|Spr|31|pr pro prv spr sprüche sprueche sprichwörter
21|ECC|Eccl|Ecclesiastes|Prediger|Eccl|Pred|12|ec ecc pred prd koh kohelet qoh
22|SNG|Song|Song of Songs|Hoheslied|Song|Hld|8|sng so sol sos ss hld hoheslied hohelied canticles songofsolomon solomonssong
23|ISA|Isa|Isaiah|Jesaja|Isa|Jes|66|is jes
24|JER|Jer|Jeremiah|Jeremia|Jer|Jer|52|je jr
25|LAM|Lam|Lamentations|Klagelieder|Lam|Kla|5|la klgl kla klagl
26|EZK|Ezek|Ezekiel|Hesekiel|Ezek|Hes|48|eze ezk ez hes ezechiel
27|DAN|Dan|Daniel|Daniel|Dan|Dan|12|da dn
28|HOS|Hos|Hosea|Hosea|Hos|Hos|14|ho
29|JOL|Joel|Joel|Joel|Joel|Joel|3|jol joe
30|AMO|Amos|Amos|Amos|Amos|Am|9|am amo
31|OBA|Obad|Obadiah|Obadja|Obad|Obd|1|ob oba obd
32|JON|Jonah|Jonah|Jona|Jonah|Jona|4|jon jnh
33|MIC|Mic|Micah|Micha|Mic|Mi|7|mi mch
34|NAM|Nah|Nahum|Nahum|Nah|Nah|3|na nam
35|HAB|Hab|Habakkuk|Habakuk|Hab|Hab|3|hb habakuk
36|ZEP|Zeph|Zephaniah|Zefanja|Zeph|Zef|3|zep zp zef zephanja
37|HAG|Hag|Haggai|Haggai|Hag|Hag|2|hg
38|ZEC|Zech|Zechariah|Sacharja|Zech|Sach|14|zec zc sach sacharja
39|MAL|Mal|Malachi|Maleachi|Mal|Mal|4|ml maleachi
40|MAT|Matt|Matthew|Matthäus|Matt|Mt|28|mt mat matthaeus
41|MRK|Mark|Mark|Markus|Mark|Mk|16|mk mr mrk mar
42|LUK|Luke|Luke|Lukas|Luke|Lk|24|lk lu luk
43|JHN|John|John|Johannes|John|Joh|21|jn jhn joh jo
44|ACT|Acts|Acts|Apostelgeschichte|Acts|Apg|28|ac act apg
45|ROM|Rom|Romans|Römer|Rom|Röm|16|ro rm röm roem
46|1CO|1Cor|1 Corinthians|1. Korinther|1Cor|1Kor|16|1co 1kor
47|2CO|2Cor|2 Corinthians|2. Korinther|2Cor|2Kor|13|2co 2kor
48|GAL|Gal|Galatians|Galater|Gal|Gal|6|ga
49|EPH|Eph|Ephesians|Epheser|Eph|Eph|6|ep
50|PHP|Phil|Philippians|Philipper|Phil|Phil|4|php pp
51|COL|Col|Colossians|Kolosser|Col|Kol|4|co kol
52|1TH|1Thess|1 Thessalonians|1. Thessalonicher|1Thess|1Thes|5|1th 1thes
53|2TH|2Thess|2 Thessalonians|2. Thessalonicher|2Thess|2Thes|3|2th 2thes
54|1TI|1Tim|1 Timothy|1. Timotheus|1Tim|1Tim|6|1ti 1tm
55|2TI|2Tim|2 Timothy|2. Timotheus|2Tim|2Tim|4|2ti 2tm
56|TIT|Titus|Titus|Titus|Titus|Tit|3|ti tit
57|PHM|Phlm|Philemon|Philemon|Phlm|Phlm|1|phm plm phlm philem
58|HEB|Heb|Hebrews|Hebräer|Heb|Hebr|13|he hebr hebraeer
59|JAS|Jas|James|Jakobus|Jas|Jak|5|jas ja jm jam jak
60|1PE|1Pet|1 Peter|1. Petrus|1Pet|1Petr|5|1pe 1pt 1petr
61|2PE|2Pet|2 Peter|2. Petrus|2Pet|2Petr|3|2pe 2pt 2petr
62|1JN|1John|1 John|1. Johannes|1John|1Joh|5|1jn 1jo 1joh 1jhn
63|2JN|2John|2 John|2. Johannes|2John|2Joh|1|2jn 2jo 2joh 2jhn
64|3JN|3John|3 John|3. Johannes|3John|3Joh|1|3jn 3jo 3joh 3jhn
65|JUD|Jude|Jude|Judas|Jude|Jud|1|jud jd
66|REV|Rev|Revelation|Offenbarung|Rev|Offb|22|re rv apk offb off apokalypse apocalypse revelations`;

export const BOOKS: Book[] = rows.trim().split('\n').map((r) => {
  const [n, code, osis, en, de, abEn, abDe, ch, alias] = r.split('|');
  return { n: +n, code, osis, en, de, abEn, abDe, ch: +ch, alias: alias.split(' ') };
});

export const norm = (s: string) =>
  s.toLowerCase().normalize('NFC').replace(/^(iii|ii|i)\.?\s+(?=[a-zäöü])/, (_, r: string) => String(r.length)).replace(/[.\s’']/g, '');

// Commentaries converted from old software put the number last: "Co1 13:4"
for (const [ab, first] of [['sa', 9], ['kg', 11], ['ki', 11], ['ch', 13], ['co', 46], ['th', 52], ['ti', 54], ['pe', 60], ['jo', 62]] as [string, number][])
  for (let i = 1; i <= (ab === 'jo' ? 3 : 2); i++) BOOKS[first + i - 2].alias.push(ab + i);

const byKey = new Map<string, Book>();
for (const b of BOOKS) for (const k of [b.code, b.osis, b.en, b.de, b.abEn, b.abDe, ...b.alias]) byKey.set(norm(k), b);
export const ALL_NAMES = [...byKey.keys()];

export const bookByNo = (n: number): Book | undefined => BOOKS[n - 1];

/** Finds a book by any name or abbreviation; an unambiguous beginning (3+ letters) is enough. */
export function findBook(name: string): Book | undefined {
  const k = norm(name);
  const hit = byKey.get(k);
  if (hit || k.replace(/^\d/, '').length < 3) return hit;
  const c = new Set(BOOKS.filter((b) => norm(b.en).startsWith(k) || norm(b.de).startsWith(k)));
  return c.size === 1 ? [...c][0] : undefined;
}

export const vid = (b: number, c: number, v: number) => b * 1_000_000 + c * 1000 + v;
export const unvid = (id: number) => ({ b: Math.floor(id / 1_000_000), c: Math.floor(id / 1000) % 1000, v: id % 1000 });
export const isOT = (id: number) => id < 40_000_000;
