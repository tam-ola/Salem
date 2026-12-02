// Verses the user adds from the full Bible (SPEC.md §9, phase 8). The text
// comes only from data/kjv.json; nothing here writes or alters verse text.

import { chunkText } from './chunking.js';
import { formatReference } from './refparse.js';
import { bookIndex } from './bible.js';

let kjvPromise = null;

// Lazy: the 4 MB file is fetched only when the picker first opens.
export function loadKjv() {
  // Relative to this module, so it works from any page and under a Pages subpath.
  kjvPromise ??= fetch(new URL('../data/kjv.json', import.meta.url)).then((r) => {
    if (!r.ok) throw new Error(`could not load data/kjv.json (HTTP ${r.status})`);
    return r.json();
  }).catch((err) => { kjvPromise = null; throw err; });
  return kjvPromise;
}

export const kjvBook = (kjv, name) => kjv[bookIndex(name)];

export function trackFor(span, words) {
  if (span >= 7 || words > 120) return 'reflection';
  return span >= 3 ? 'passage' : 'verse';
}

const difficultyFor = (words) => (words <= 12 ? 1 : words <= 20 ? 2 : words <= 30 ? 3 : words <= 45 ? 4 : 5);

export function verseId(slug, chapter, start, end) {
  return `${slug}-${chapter}-${start}${end > start ? `-${end}` : ''}`;
}

// The library entry with exactly this reference, if there is one.
export function findInLibrary(library, book, chapter, start, end) {
  return library.verses.find((v) => v.book === book && v.chapter === chapter && v.verse_start === start && v.verse_end === end && !v.subverse);
}

export function buildUserVerse(kjv, book, chapter, start, end, now) {
  const b = kjvBook(kjv, book);
  const ch = b?.chapters[chapter - 1];
  if (!ch) throw new Error(`${book} has no chapter ${chapter}`);
  if (start < 1 || end > ch.length || end < start) throw new Error(`${book} ${chapter} has verses 1 to ${ch.length}`);
  const verses = ch.slice(start - 1, end);
  const text = verses.join(' ');
  const wordCount = text.split(' ').filter(Boolean).length;
  const span = end - start + 1;
  return {
    id: verseId(b.abbrev, chapter, start, end),
    reference: formatReference(book, chapter, start, end),
    book, chapter, verse_start: start, verse_end: end, subverse: null,
    text, verses, chunks: chunkText(text),
    word_count: wordCount, verse_span: span, archaic_score: 0, difficulty: difficultyFor(wordCount),
    track: trackFor(span, wordCount),
    themes: [], occasions: [], collection: 'personal', note: null, gloss: null,
    confusables: [], overlaps: [], flags: ['user-added'], source_refs: [],
    user_added: true, added_at: now,
  };
}
