// Phrase-level chunks for verses over 25 words (SPEC.md §9). Cuts at
// punctuation once a chunk has 12 words, or at 28 words regardless, and never
// leaves a tail shorter than 5 words. Reproduces 317 of the 323 multi-chunk
// verses in library.json exactly. Chunks rejoin with spaces to the text.

export const CHUNK_ABOVE = 25;
const MIN = 12;
const MAX = 28;
const TAIL = 5;

export function chunkText(text) {
  const words = text.split(' ').filter(Boolean);
  if (words.length <= CHUNK_ABOVE) return [words.join(' ')];
  const out = [];
  let cur = [];
  for (let i = 0; i < words.length; i++) {
    cur.push(words[i]);
    const left = words.length - i - 1;
    if (left === 0) break;
    const stop = /[,;:.?!]['’)]?$/.test(words[i]);
    if ((stop && cur.length >= MIN && left >= TAIL) || cur.length >= MAX) {
      out.push(cur.join(' '));
      cur = [];
    }
  }
  if (cur.length < TAIL && out.length) out[out.length - 1] += ` ${cur.join(' ')}`;
  else out.push(cur.join(' '));
  return out;
}
