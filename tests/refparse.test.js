import { test, assert, equal } from './assert.js';
import { loadLibrary } from './fixtures.js';
import { parseReference, parseBook, referenceMatches, formatReference } from '../src/refparse.js';

const G = 'reference parsing';
const p = (s) => parseReference(s);

test(G, 'the loose formats from the spec', () => {
  equal(p('jn 3:16'), { book: 'John', chapter: 3, segments: [{ start: 16, end: 16 }] });
  equal(p('John 3.16'), { book: 'John', chapter: 3, segments: [{ start: 16, end: 16 }] });
  equal(p('psalm 27:4,7'), { book: 'Psalms', chapter: 27, segments: [{ start: 4, end: 4 }, { start: 7, end: 7 }] });
  equal(p('Rom 8:28-30'), { book: 'Romans', chapter: 8, segments: [{ start: 28, end: 30 }] });
});

test(G, 'numbered books, roman numerals, whole chapters and prefixes', () => {
  equal(p('1 cor 13:4').book, '1 Corinthians');
  equal(p('1co 13').segments, null);
  equal(p('I John 4:8').book, '1 John');
  equal(p('ii tim 3:16').book, '2 Timothy');
  equal(p('3 jn 1:2').book, '3 John');
  equal(p('Song 2:4').book, 'Song of Solomon');
  equal(p('ps 23'), { book: 'Psalms', chapter: 23, segments: null });
  equal(p('phil 4:13').book, 'Philippians');
  equal(p('philem 1:6').book, 'Philemon');
  equal(p('philip 4:6').book, 'Philippians');
  equal(p('Rev. 3:20').book, 'Revelation');
  equal(p('jude 1:24-25').book, 'Jude');
  equal(p('Jer 29 : 11').segments, [{ start: 11, end: 11 }]);
  equal(p('Isa 40:28–31').segments, [{ start: 28, end: 31 }], 'en dash');
});

test(G, 'things that are not references', () => {
  equal(p('the lord is my shepherd'), null);
  equal(p('xyz 1:1'), null);
  equal(p('john'), null, 'a book alone is not a reference');
  equal(p('rom 8:30-28'), null, 'backwards range');
  equal(parseBook('j'), null);
});

test(G, 'every book name and every library reference parses back to itself', async () => {
  const lib = await loadLibrary();
  for (const v of lib.verses) {
    const r = p(v.reference.replace(/[bc]$/, ''));
    assert(r, v.reference);
    equal([r.book, r.chapter], [v.book, v.chapter], v.reference);
    assert(referenceMatches(r, v), `${v.reference} matches itself`);
    equal(formatReference(v.book, v.chapter, v.verse_start, v.verse_end), v.reference.replace(/[bc]$/, ''), 'formats like the library');
  }
});
