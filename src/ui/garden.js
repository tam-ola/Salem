// The garden's illustrations: one flower per theme at four growth stages,
// the sparrow, and the sky scene that follows the time of day. Colours come
// from tokens.css (--fl-*, --sky-*, --bird-*). Motion is CSS and stops under
// prefers-reduced-motion.

const fill = (v) => `style="fill:var(${v})"`;
const stroke = (v, w) => `style="stroke:var(${v});stroke-width:${w};fill:none" stroke-linecap="round"`;

// How each theme's flower is drawn. `n` is a petal or floret count.
export const FLOWERS = {
  children: { name: 'pink daisy', kind: 'daisy', n: 12 },
  deliverance: { name: 'poppy', kind: 'round', n: 4 },
  favour: { name: 'rose', kind: 'rose' },
  guidance: { name: 'bluebell', kind: 'bell' },
  healing: { name: 'chamomile', kind: 'daisy', n: 14 },
  peace: { name: 'lily', kind: 'pointed', n: 6 },
  praise: { name: 'sunflower', kind: 'sun', n: 16 },
  prayer: { name: 'lavender', kind: 'spike', n: 7 },
  promises: { name: 'iris', kind: 'pointed', n: 3 },
  protection: { name: 'tulip', kind: 'tulip' },
  provision: { name: 'wheat', kind: 'wheat', n: 6 },
  strength: { name: 'marigold', kind: 'sun', n: 14 },
  trust: { name: 'forget-me-not', kind: 'round', n: 5 },
  warfare: { name: 'sword lily', kind: 'spike', n: 5 },
  wisdom: { name: 'olive sprig', kind: 'olive' },
  none: { name: 'meadow flower', kind: 'round', n: 6 },
};

export const flowerTheme = (themes) => (themes ?? []).find((t) => FLOWERS[t]) ?? 'none';

function bloom(theme) {
  const f = FLOWERS[theme];
  const a = `--fl-${theme}`;
  const c = `--fl-${theme}-c`;
  const cx = 20;
  const cy = 15;
  const ring = (rx, ry, r, n, extra = '') => Array.from({ length: n }, (_, i) => `<ellipse cx="${cx}" cy="${cy - r}" rx="${rx}" ry="${ry}" ${fill(a)} ${extra} transform="rotate(${(360 / n) * i} ${cx} ${cy})"/>`).join('');
  switch (f.kind) {
    case 'daisy': return ring(1.8, 5.2, 5.5, f.n, `style="fill:var(${a});stroke:var(--fl-edge);stroke-width:.4"`) + `<circle cx="${cx}" cy="${cy}" r="3.4" ${fill(c)}/>`;
    case 'round': return ring(4.6, 5.4, 4.2, f.n) + `<circle cx="${cx}" cy="${cy}" r="2.6" ${fill(c)}/>`;
    case 'sun': return ring(2.1, 5.6, 7, f.n) + `<circle cx="${cx}" cy="${cy}" r="5" ${fill(c)}/>`;
    case 'pointed': return Array.from({ length: f.n }, (_, i) => `<path d="M${cx} ${cy} q -3.6 -5 0 -11 q 3.6 6 0 11z" style="fill:var(${a});stroke:var(--fl-edge);stroke-width:.5" transform="rotate(${(360 / f.n) * i} ${cx} ${cy})"/>`).join('') + `<circle cx="${cx}" cy="${cy}" r="1.8" ${fill(c)}/>`;
    case 'rose': return `<circle cx="${cx}" cy="${cy}" r="7.5" ${fill(a)}/><path d="M${cx - 4} ${cy} a4 4 0 1 1 6 3.5 a3 3 0 1 1 -3 -5" ${stroke(c, 1.4)}/>`;
    case 'tulip': return `<path d="M${cx - 6.5} ${cy - 6} q 0 13 6.5 13 q 6.5 0 6.5 -13 l -3.2 3.5 -3.3 -5 -3.3 5z" ${fill(a)}/><path d="M${cx} ${cy - 5} v 11" ${stroke(c, 0.8)}/>`;
    case 'bell': return `<path d="M${cx} ${cy + 12} q 0 -10 0 -16 M${cx} ${cy - 3} q -3 1 -6 5 M${cx} ${cy - 3} q 3 1 6 6" ${stroke('--fl-stem', 1.2)}/>`
      + [[-6, 2], [0, -3], [6, 3]].map(([dx, dy]) => `<path d="M${cx + dx} ${cy + dy - 4} q -4.2 1 -4 6.5 l 1.4 -1 1.3 1.2 1.3 -1.2 1.3 1.2 1.4 -1 q .2 -5.5 -2.7 -5.7z" ${fill(a)}/>`).join('');
    case 'spike': return Array.from({ length: f.n }, (_, i) => `<ellipse cx="${cx + (i % 2 ? 2.4 : -2.4)}" cy="${cy + 9 - i * 4}" rx="2.6" ry="3" ${fill(i % 2 ? a : c)}/>`).join('');
    case 'wheat': return `<path d="M${cx} ${cy + 10} V ${cy - 9}" ${stroke(c, 1.2)}/>` + Array.from({ length: f.n }, (_, i) => {
      const x = cx + (i % 2 ? 2.6 : -2.6);
      const y = cy + 7 - i * 3.2;
      return `<ellipse cx="${x}" cy="${y}" rx="1.9" ry="3.3" ${fill(a)} transform="rotate(${i % 2 ? 25 : -25} ${x} ${y})"/>`;
    }).join('');
    case 'olive': return `<path d="M${cx} ${cy + 10} q 2 -10 -1 -18" ${stroke('--bird-dark', 1.3)}/>`
      + [[-5, 6, -40], [5, 2, 40], [-5, -3, -35], [5, -7, 35]].map(([dx, dy, r]) => `<ellipse cx="${cx + dx}" cy="${cy + dy}" rx="2" ry="5" ${fill(a)} transform="rotate(${r} ${cx + dx} ${cy + dy})"/>`).join('')
      + `<circle cx="${cx + 1.5}" cy="${cy + 4}" r="1.9" ${fill(c)}/><circle cx="${cx - 1.5}" cy="${cy - 5}" r="1.7" ${fill(c)}/>`;
    default: return '';
  }
}

// stage: 0 seed, 1 sprout, 2 bud, 3 bloom. `known` adds a gold ring.
export function flowerSvg(theme, stage, width = 34, { sway = true, known = false, grow = false } = {}) {
  const t = FLOWERS[theme] ? theme : 'none';
  let g = '';
  if (stage === 0) g = `<ellipse cx="20" cy="55" rx="3.5" ry="2.5" ${fill('--fl-seed')}/>`;
  if (stage >= 1) {
    const top = stage === 1 ? 44 : 18;
    g += `<path d="M20 58 C 19 ${top + 14} 21 ${top + 8} 20 ${top}" ${stroke('--fl-stem', 2.2)}/>`;
    g += `<path d="M20 ${stage === 1 ? 50 : 44} c -6 0 -9 -3 -9 -7 5 0 9 3 9 7z" ${fill('--fl-leaf')}/>`;
    if (stage >= 2) g += `<path d="M20 36 c 6 0 9 -3 9 -7 -5 0 -9 3 -9 7z" ${fill('--fl-leaf')}/>`;
  }
  if (stage === 2) g += `<ellipse cx="20" cy="15" rx="4.5" ry="6.5" style="fill:var(--fl-${t});stroke:var(--fl-leaf);stroke-width:1.4"/>`;
  const head = stage === 3 ? `<g class="${grow ? 'bloomin' : ''}">${bloom(t)}${known ? `<circle cx="20" cy="15" r="10" ${stroke('--gold', 1.4)}/>` : ''}</g>` : '';
  const delay = (t.length % 7) * -0.6;
  const span = document.createElement('span');
  span.className = 'flower';
  span.innerHTML = `<svg width="${width}" height="${width * 1.5}" viewBox="0 0 40 60" aria-hidden="true" focusable="false" style="overflow:visible"><g class="${sway ? 'sway' : ''} ${grow ? 'grow' : ''}" style="animation-delay:${delay}s">${g}${head}</g></svg>`;
  return span;
}

// The sparrow: a small original garden bird who hops and blinks.
export function sparrowSvg(size = 56, { flip = false } = {}) {
  const span = document.createElement('span');
  span.className = `sparrow ${flip ? 'flip' : ''}`;
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><g class="body-g">
    <path d="M10 40 L1 34 L4 44 Z" ${fill('--bird-tail')}/>
    <ellipse cx="28" cy="40" rx="18" ry="13" ${fill('--bird-back')}/>
    <ellipse cx="31" cy="45" rx="12" ry="8" ${fill('--bird-belly')}/>
    <path d="M17 36 q 10 -8 20 2 q -9 8 -20 -2z" ${fill('--bird-dark')}/><path d="M20 37 q 7 -3 13 1" ${stroke('--bird-stripe', 1.2)}/>
    <path d="M25 52 v 6 m6 -6 v 6 m-8 0 h4 m3 0 h4" ${stroke('--bird-legs', 1.6)}/>
    <g class="head"><circle cx="44" cy="27" r="11" ${fill('--bird-back')}/><path d="M36 22 q 8 -9 16 -1 q -8 -2 -16 1z" ${fill('--bird-dark')}/>
      <ellipse cx="47" cy="31" rx="6" ry="4.5" ${fill('--bird-belly')}/><path d="M54 26 l 8 2.5 l -8 2.5z" ${fill('--bird-beak')}/>
      <circle cx="48" cy="25" r="2.4" ${fill('--bird-eye')}/><circle cx="48.8" cy="24.2" r=".8" ${fill('--pebble-hi')}/>
      <ellipse class="lid" cx="48" cy="25" rx="2.7" ry="2.7" ${fill('--bird-back')}/>
      <circle cx="42" cy="30" r="2" ${fill('--bird-cheek')} opacity=".55"/></g></g></svg>`;
  return span;
}

export function timeOfDay(t) {
  const h = new Date(t).getHours();
  if (h >= 5 && h < 11) return 'morning';
  if (h >= 11 && h < 17) return 'day';
  if (h >= 17 && h < 20) return 'dusk';
  return 'night';
}

// The garden scene. `plants` is [{ theme, stage, known }], drawn left to right.
export function gardenScene({ time, rain = false, plants = [], height = 200, plantSize = 34, bird = true, full = false }) {
  const W = 390;
  const h = height;
  const ground = h - 62;
  const v = (k) => `var(--${k}-${time})`;
  const night = time === 'night';
  let svg = `<svg viewBox="0 0 ${W} ${h}" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
    <defs><linearGradient id="sky-${time}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--sky-${time}-top)"/><stop offset="1" style="stop-color:var(--sky-${time}-bottom)"/></linearGradient></defs>
    <rect width="${W}" height="${h}" fill="url(#sky-${time})"/>`;
  if (night) {
    for (let i = 0; i < 24; i++) svg += `<circle class="twinkle" style="fill:var(--star);animation-delay:${(i * 0.37) % 3}s" cx="${(i * 71) % W}" cy="${(i * 37) % Math.max(20, ground - 60) + 8}" r="${i % 3 ? 1 : 1.6}"/>`;
    svg += `<circle cx="${W - 70}" cy="46" r="18" style="fill:${v('sun')}"/><circle cx="${W - 62}" cy="40" r="16" style="fill:var(--sky-night-top)"/>`;
  } else {
    const sx = time === 'morning' ? 70 : time === 'dusk' ? W - 80 : W / 2 + 40;
    const sy = time === 'day' ? 40 : ground - 40;
    svg += `<circle cx="${sx}" cy="${sy}" r="${time === 'day' ? 22 : 30}" style="fill:${v('sun')}"/>`;
    svg += `<g class="cloud"><ellipse cx="0" cy="44" rx="26" ry="9" style="fill:var(--cloud)" opacity=".8"/><ellipse cx="16" cy="38" rx="16" ry="10" style="fill:var(--cloud)" opacity=".8"/></g>`;
  }
  svg += `<path d="M0 ${ground - 18} Q 90 ${ground - 64} 200 ${ground - 26} T ${W} ${ground - 38} V ${h} H 0z" style="fill:var(--hill2-${time})"/>`;
  svg += `<path d="M0 ${ground} Q 120 ${ground - 30} 230 ${ground - 6} T ${W} ${ground - 10} V ${h} H 0z" style="fill:var(--hill-${time})"/>`;
  svg += `<path d="M0 ${ground + 16} Q ${W / 2} ${ground + 8} ${W} ${ground + 16} V ${h} H 0z" style="fill:var(--earth${night ? '-night' : ''})"/>`;
  svg += `<g ${stroke(night ? '--fence-night' : '--fence', 4)}><path d="M${W - 92} ${ground - 4} v 34 M${W - 52} ${ground - 4} v 34 M${W - 104} ${ground + 6} H ${W - 40}"/></g></svg>`;

  const scene = document.createElement('div');
  scene.className = `scene ${full ? 'full' : ''} ${night ? 'night' : ''}`;
  scene.style.setProperty('--scene-h', `${h}px`);
  scene.innerHTML = svg;
  const shown = plants.slice(0, 9);
  const spacing = (W - 140) / Math.max(shown.length, 5);
  shown.forEach((p, i) => {
    const pos = document.createElement('span');
    pos.className = 'scene-plant';
    pos.style.left = `${((14 + i * spacing) / W) * 100}%`;
    pos.style.bottom = `${h - ground - 24 - (plantSize - 34) * 0.4 + (i % 2) * 6}px`;
    pos.append(flowerSvg(p.theme, p.stage, plantSize, { known: p.known }));
    scene.append(pos);
  });
  if (night) {
    for (let i = 0; i < 7; i++) {
      const f = document.createElement('span');
      f.className = 'firefly';
      f.style.cssText = `left:${6 + i * 13}%;bottom:${70 + (i % 3) * 30}px;animation-delay:${i * -0.8}s`;
      scene.append(f);
    }
  }
  if (rain) {
    const r = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    r.setAttribute('class', 'rain');
    r.setAttribute('viewBox', `0 0 ${W} ${h}`);
    r.setAttribute('preserveAspectRatio', 'none');
    r.setAttribute('aria-hidden', 'true');
    r.innerHTML = Array.from({ length: 34 }, (_, i) => `<line x1="${(i * 37) % W}" y1="0" x2="${(i * 37) % W - 4}" y2="14" style="animation-delay:${((i * 0.13) % 0.9).toFixed(2)}s"/>`).join('');
    scene.append(r);
  }
  if (bird) {
    const b = sparrowSvg(full ? 60 : 48, { flip: true });
    b.classList.add('scene-bird');
    b.style.bottom = `${h - ground + 22}px`;
    scene.append(b);
  }
  return scene;
}

const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// The sparrow flies in with a word in its beak and drops it at `target`.
// Resolves when it arrives; the caller then places the word.
export function deliver(target, label) {
  if (reduced() || !target) return Promise.resolve();
  return new Promise((resolve) => {
    const courier = document.createElement('div');
    courier.className = 'courier';
    const word = document.createElement('span');
    word.className = 'chip carried';
    word.append(label);
    courier.append(sparrowSvg(54, { flip: true }), word);
    const r = target.getBoundingClientRect();
    courier.style.left = `${window.innerWidth + 20}px`;
    courier.style.top = `${Math.max(10, r.top - 90)}px`;
    document.body.append(courier);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      courier.style.left = `${Math.max(4, Math.min(r.left - 10, window.innerWidth - 120))}px`;
      courier.style.top = `${r.top - 40}px`;
    }));
    setTimeout(() => {
      resolve();
      courier.classList.add('away');
      courier.style.left = '-90px';
      courier.style.top = `${r.top - 160}px`;
      setTimeout(() => courier.remove(), 600);
    }, 720);
  });
}

// A small burst of leaves at an element, for a correct answer.
export function leafBurst(at) {
  if (reduced() || !at) return;
  const r = at.getBoundingClientRect();
  for (let i = 0; i < 9; i++) {
    const l = document.createElement('i');
    l.className = 'leafpop';
    const a = (i / 9) * Math.PI * 2;
    l.style.left = `${r.left + r.width / 2}px`;
    l.style.top = `${r.top + Math.min(r.height / 2, 60)}px`;
    l.style.setProperty('--x', `${Math.cos(a) * 70}px`);
    l.style.setProperty('--y', `${Math.sin(a) * 50 - 30}px`);
    document.body.append(l);
    setTimeout(() => l.remove(), 1200);
  }
}
