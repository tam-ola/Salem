// Parses the loose reference formats people actually type (SPEC.md §9):
//   jn 3:16   John 3.16   psalm 27:4,7   Rom 8:28-30   1 cor 13   I John 4:8
// Returns { book, chapter, segments } where segments is a list of
// { start, end } verse ranges, or null for a whole chapter. Returns null when
// the input is not a reference.

import { BOOKS } from './bible.js';

const ALIASES = {
  Genesis: ['gen', 'ge', 'gn'], Exodus: ['exo', 'ex', 'exod'], Leviticus: ['lev', 'lv', 'le'], Numbers: ['num', 'nm', 'nb', 'nu'],
  Deuteronomy: ['deut', 'deu', 'dt', 'de'], Joshua: ['josh', 'jos', 'jsh'], Judges: ['judg', 'jdg', 'jg', 'jdgs'], Ruth: ['ruth', 'rth', 'ru', 'rt'],
  '1 Samuel': ['1sam', '1sa', '1sm', '1s'], '2 Samuel': ['2sam', '2sa', '2sm', '2s'], '1 Kings': ['1kgs', '1ki', '1kin', '1k'], '2 Kings': ['2kgs', '2ki', '2kin', '2k'],
  '1 Chronicles': ['1chr', '1ch', '1chron'], '2 Chronicles': ['2chr', '2ch', '2chron'], Ezra: ['ezr', 'ezra'], Nehemiah: ['neh', 'ne'], Esther: ['est', 'esth', 'es'],
  Job: ['job', 'jb'], Psalms: ['ps', 'psa', 'psalm', 'psalms', 'pss', 'psm', 'pslm'], Proverbs: ['prov', 'pro', 'prv', 'pr'], Ecclesiastes: ['eccl', 'ecc', 'eccles', 'ec', 'qoh'],
  'Song of Solomon': ['song', 'sos', 'sng', 'so', 'songofsongs', 'canticles', 'cant', 'ss'], Isaiah: ['isa', 'is'], Jeremiah: ['jer', 'je', 'jr'], Lamentations: ['lam', 'la'],
  Ezekiel: ['ezek', 'eze', 'ezk'], Daniel: ['dan', 'da', 'dn'], Hosea: ['hos', 'ho'], Joel: ['joel', 'jl', 'joe'], Amos: ['amos', 'am', 'amo'], Obadiah: ['obad', 'ob', 'oba'],
  Jonah: ['jonah', 'jnh', 'jon'], Micah: ['mic', 'mc'], Nahum: ['nah', 'na', 'nam'], Habakkuk: ['hab', 'hb'], Zephaniah: ['zeph', 'zep', 'zp'], Haggai: ['hag', 'hg'],
  Zechariah: ['zech', 'zec', 'zc'], Malachi: ['mal', 'ml'], Matthew: ['matt', 'mat', 'mt'], Mark: ['mark', 'mrk', 'mk', 'mr'], Luke: ['luke', 'luk', 'lk'],
  John: ['john', 'jhn', 'jn', 'joh'], Acts: ['acts', 'act', 'ac'], Romans: ['rom', 'ro', 'rm'], '1 Corinthians': ['1cor', '1co'], '2 Corinthians': ['2cor', '2co'],
  Galatians: ['gal', 'ga'], Ephesians: ['eph', 'ephes'], Philippians: ['phil', 'php', 'pp'], Colossians: ['col', 'co'], '1 Thessalonians': ['1thess', '1thes', '1th'],
  '2 Thessalonians': ['2thess', '2thes', '2th'], '1 Timothy': ['1tim', '1ti', '1tm'], '2 Timothy': ['2tim', '2ti', '2tm'], Titus: ['titus', 'tit', 'ti'],
  Philemon: ['philem', 'phm', 'phlm', 'pm'], Hebrews: ['heb', 'he'], James: ['jas', 'jm', 'james'], '1 Peter': ['1pet', '1pe', '1pt', '1p'], '2 Peter': ['2pet', '2pe', '2pt', '2p'],
  '1 John': ['1john', '1jn', '1jhn', '1jo'], '2 John': ['2john', '2jn', '2jhn', '2jo'], '3 John': ['3john', '3jn', '3jhn', '3jo'], Jude: ['jude', 'jud', 'jd'],
  Revelation: ['rev', 're', 'rv', 'revelation', 'revelations', 'apocalypse'],
};

const key = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const LOOKUP = new Map();
for (const book of BOOKS) {
  LOOKUP.set(key(book), book);
  for (const a of ALIASES[book] ?? []) if (!LOOKUP.has(a)) LOOKUP.set(a, book);
}

const ORDINALS = { i: '1', ii: '2', iii: '3', first: '1', second: '2', third: '3', '1st': '1', '2nd': '2', '3rd': '3' };

export function parseBook(text) {
  let t = text.trim().toLowerCase().replace(/\./g, ' ').replace(/\s+/g, ' ');
  const m = t.match(/^(i{1,3}|first|second|third|1st|2nd|3rd)\s+(.*)$/);
  if (m) t = `${ORDINALS[m[1]]} ${m[2]}`;
  const k = key(t);
  if (!k) return null;
  if (LOOKUP.has(k)) return LOOKUP.get(k);
  // Unique prefix of a full name: "philip" -> Philippians, "eccle" -> Ecclesiastes.
  if (k.replace(/^\d/, '').length < 3) return null;
  const hits = BOOKS.filter((b) => key(b).startsWith(k));
  return hits.length === 1 ? hits[0] : null;
}

export function parseReference(text) {
  const t = String(text).trim().replace(/[–—]/g, '-');
  const m = t.match(/^((?:[123]|i{1,3}|first|second|third|1st|2nd|3rd)?\s*[a-z][a-z .]*?)\s*(\d+)\s*(?:[:.]\s*([\d\s,;-]+))?\s*$/i);
  if (!m) return null;
  const book = parseBook(m[1]);
  if (!book) return null;
  const chapter = Number(m[2]);
  if (!m[3]) return { book, chapter, segments: null };
  const segments = [];
  for (const part of m[3].split(/[,;]/).map((p) => p.trim()).filter(Boolean)) {
    const r = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!r) return null;
    const start = Number(r[1]);
    const end = r[2] ? Number(r[2]) : start;
    if (end < start) return null;
    segments.push({ start, end });
  }
  return segments.length ? { book, chapter, segments } : null;
}

// Does a library verse fall inside a parsed reference?
export function referenceMatches(ref, verse) {
  if (!ref || verse.book !== ref.book) return false;
  if (ref.chapter == null) return true;
  if (verse.chapter !== ref.chapter) return false;
  if (!ref.segments) return true;
  return ref.segments.some((s) => verse.verse_start <= s.end && verse.verse_end >= s.start);
}

// Display form, as the library writes it: Psalms is "Psalm" for one psalm.
export function formatReference(book, chapter, start, end) {
  const name = book === 'Psalms' ? 'Psalm' : book;
  return `${name} ${chapter}:${start}${end > start ? `-${end}` : ''}`;
}
