// The picture in the header. Each theme has its own, and all of them show the
// number: flowers open, windows light up and cats wake up where a bit is 1.

import { onNumberChange, state } from '../state.js';
import { flipBit } from './bits.js';
import { byId, findAll, on } from './dom.js';
import { catsHtml } from './funky-cats.js';

const isLowBitSet = (bit) => (((state.value ?? 0n) >> BigInt(bit)) & 1n) === 1n;

// ---------- Light: a flower for each of the last 8 bits, highest first ----------

const GROUND = 126;
const FLOWERS = [
  { height: 72, color: '#ff9c8f' },
  { height: 90, color: '#a996f7' },
  { height: 64, color: '#ffc84a' },
  { height: 82, color: '#f59ac6' },
  { height: 70, color: '#7cc3f4' },
  { height: 92, color: '#ff9c8f' },
  { height: 66, color: '#a996f7' },
  { height: 80, color: '#ffc84a' },
];

function flowerSvg({ height, color }, index) {
  const x = 30 + index * 39;
  const top = GROUND - height;
  const petals = [0, 72, 144, 216, 288].map(
    (angle) =>
      `<circle cx="${x}" cy="${top - 9}" r="7.5" transform="rotate(${angle} ${x} ${top})"/>`,
  );
  return `
    <g>
      <path class="stem" d="M${x} ${GROUND}V${top}
        M${x} 112q-12-1-13-12 12 0 13 12
        M${x} 104q11-1 12-11-11 0-12 11"/>
      <path class="bud" d="M${x} ${top - 9}q11 11 0 19-11-8 0-19"/>
      <g class="bloom" fill="${color}">
        ${petals.join('')}
        <circle cx="${x}" cy="${top}" r="5" fill="#fff"/>
      </g>
    </g>`;
}

// ---------- Night: a window for each of the last 32 bits, one building per byte ----------

const BUILDINGS = [
  { left: 23, top: 74, columns: 4 },
  { left: 125, top: 29, columns: 2 },
  { left: 193, top: 65, columns: 4 },
  { left: 295, top: 36, columns: 2 },
];

function windowsSvg({ left, top, columns }) {
  const columnGap = columns === 2 ? 21 : 18;
  const rowGap = columns === 2 ? 23 : 24;
  return Array.from({ length: 8 }, (_, i) => {
    const x = left + (i % columns) * columnGap;
    const y = top + Math.floor(i / columns) * rowGap;
    return `<rect x="${x}" y="${y}" width="11" height="14" rx="1.5"/>`;
  }).join('');
}

// ---------- Setting up ----------

function drawArt() {
  findAll('#flowers > g').forEach((flower, i) => {
    flower.classList.toggle('on', isLowBitSet(7 - i));
  });
  findAll('#windows rect').forEach((pane, i) => {
    pane.classList.toggle('on', isLowBitSet(31 - i));
  });
  byId('city').classList.toggle('cat-asleep', !state.value);
  for (const cat of findAll('[data-cat]')) {
    cat.setAttribute('aria-pressed', isLowBitSet(cat.dataset.cat));
  }
}

export function setUpHeaderArt() {
  byId('flowers').innerHTML = FLOWERS.map(flowerSvg).join('');
  byId('windows').innerHTML = BUILDINGS.map(windowsSvg).join('');
  byId('funky-cats').insertAdjacentHTML('beforeend', catsHtml());

  // In Funky, clicking a cat flips its bit.
  on('funky-cats', 'click', (event) => {
    const cat = event.target.closest('[data-cat]');
    if (cat) flipBit(cat.dataset.cat);
  });
  onNumberChange(drawArt);
}
