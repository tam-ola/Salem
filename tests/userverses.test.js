import { test, assert, equal } from './assert.js';
import { loadLibrary } from './fixtures.js';
import { chunkText } from '../src/chunking.js';
import { buildUserVerse, findInLibrary, trackFor, loadKjv } from '../src/userverses.js';
import { BOOKS } from '../src/bible.js';

const G = 'adding verses';
const kjv = () => loadKjv();

test(G, 'kjv.json: 66 books in order, 1,189 chapters, 31,102 verses, none empty', async () => {
  const k = await kjv();
  equal(k.map((b) => b.name), BOOKS);
  equal(k.reduce((n, b) => n + b.chapters.length, 0), 1189);
  equal(k.reduce((n, b) => n + b.chapters.reduce((m, c) => m + c.length, 0), 0), 31102);
  assert(k.every((b) => b.chapters.every((c) => c.every((v) => v.trim().length > 0))), 'no empty verse');
});

test(G, 'kjv.json agrees with library.json word for word, apart from known differences', async () => {
  const [k, lib] = [await kjv(), await loadLibrary()];
  let same = 0;
  const differ = [];
  for (const v of lib.verses) {
    const ch = k.find((b) => b.name === v.book).chapters[v.chapter - 1];
    v.verses.forEach((t, i) => {
      if (t.replace(/\bLORD\b/g, 'Lord').replace(/’/g, "'") === ch[v.verse_start - 1 + i].replace(/’/g, "'")) same++;
      else differ.push(`${v.reference}#${i}`);
    });
  }
  // Known: four printing differences (Zech 9:10, John 20:27, Acts 1:8,
  // 1 Cor 15:58), counted once per library entry that contains them, and the
  // stray words at the end of Zechariah 4:10 in library.json.
  assert(differ.length <= 6, `unexpected differences: ${differ.join(', ')}`);
  assert(same >= 1012, `${same} verses identical`);
});

test(G, 'chunking reproduces the library\'s chunks for nearly every long verse, and always rejoins', async () => {
  const lib = await loadLibrary();
  const long = lib.verses.filter((v) => v.chunks.length > 1);
  const exact = long.filter((v) => JSON.stringify(chunkText(v.text)) === JSON.stringify(v.chunks)).length;
  assert(exact >= 310, `${exact}/${long.length} exact`);
  for (const v of lib.verses) equal(chunkText(v.text).join(' '), v.text, v.reference);
  equal(chunkText('a b c').length, 1);
});

test(G, 'an added verse is built from kjv.json, with the library\'s id and reference style', async () => {
  const k = await kjv();
  const v = buildUserVerse(k, 'Psalms', 23, 1, 3, 1000);
  equal([v.id, v.reference, v.verse_span, v.track], ['psa-23-1-3', 'Psalm 23:1-3', 3, 'passage']);
  equal(v.verses, k[18].chapters[22].slice(0, 3));
  equal(v.text, v.verses.join(' '));
  equal(v.chunks.join(' '), v.text);
  equal(buildUserVerse(k, 'Jude', 1, 24, 24, 0).id, 'jud-1-24');
  equal(buildUserVerse(k, 'John', 11, 35, 35, 0).track, 'verse');
  equal(trackFor(7, 50), 'reflection');
  equal(trackFor(2, 130), 'reflection');
  let threw = false;
  try { buildUserVerse(k, 'Jude', 1, 20, 30, 0); } catch { threw = true; }
  assert(threw, 'Jude 1 has 25 verses');
});

test(G, 'a verse already in the library is found, not duplicated', async () => {
  const lib = await loadLibrary();
  const v = lib.verses.find((x) => x.id === 'psa-27-14');
  equal(findInLibrary(lib, 'Psalms', 27, 14, 14)?.id, 'psa-27-14');
  equal(findInLibrary(lib, v.book, 27, 13, 14), undefined);
});
