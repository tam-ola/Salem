// Optional wind-chime sounds, off by default (SPEC.md §10: people use this in
// church and beside sleeping children). Synthesised with Web Audio, so there
// are no sound files to download.

let enabled = false;
let ctx = null;

export const setSound = (on) => { enabled = !!on; };

const NOTES = { correct: [880, 1318.5], done: [659.3, 784, 987.8, 1318.5], hint: [1046.5] };

export function chime(kind) {
  if (!enabled) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') ctx.resume();
    const t0 = ctx.currentTime;
    (NOTES[kind] ?? NOTES.correct).forEach((freq, i) => {
      const start = t0 + i * (kind === 'done' ? 0.14 : 0.09);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.4);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 1.5);
    });
  } catch { /* audio not available: stay silent */ }
}
