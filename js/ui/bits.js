// The grid of bits: click to flip one, drag across some to read them as a number.

import { countOnes, extractBits, swapBytes, widthFor } from '../lib/numbers.js';
import { onNumberChange, state } from '../state.js';
import { openInConverter, setNumber } from './converter.js';
import { byId, copyText, findAll, formatHex, on, plural, showToast } from './dom.js';

// One hue per byte, starting with the lowest.
const BYTE_HUES = [25, 255, 145, 310, 70, 200, 350, 115];

const isBitSet = (value, bit) => ((value >> BigInt(bit)) & 1n) === 1n;

export function flipBit(bit) {
  setNumber((state.value ?? 0n) ^ (1n << BigInt(bit)));
}

// ---------- Grid ----------

let drawnWidth = null;
let drawnValue = null;

function buildGrid() {
  let html = '';
  for (let high = state.width - 1; high > 0; high -= 4) {
    const bits = [high, high - 1, high - 2, high - 3];
    const hue = BYTE_HUES[Math.floor(high / 8) % BYTE_HUES.length];
    html += `
      <div class="nibble" data-nibble="${(high - 3) / 4}" style="--byte-hue: ${hue}">
        <b></b>
        ${bits.map((bit) => `<button data-bit="${bit}" aria-label="Bit ${bit}"></button>`).join('')}
        ${bits.map((bit) => `<span data-position="${bit}">${bit}</span>`).join('')}
      </div>`;
  }
  byId('bit-grid').innerHTML = html;
  byId('bit-grid').dataset.size = state.width;
  drawnWidth = state.width;
  drawnValue = null;
}

/** Restart the animation on the bits that changed. */
function animateChanges(buttons) {
  if (!buttons.length) return;
  void byId('bit-grid').offsetWidth; // one layout pass is enough to restart them all
  for (const button of buttons) button.classList.add('changed');
}

function describeBits(value) {
  if (value === null) return 'No number yet';
  const count = countOnes(value);
  if (!count) return 'No bits set to 1';

  const digits = value.toString(2);
  const highest = digits.length - 1;
  const lowest = highest - digits.lastIndexOf('1');
  const where =
    count === 1
      ? `It's bit ${highest}.`
      : `Highest is bit ${highest}, lowest is bit ${lowest}.`;
  return `${plural(count, 'bit')} set to 1. ${where}`;
}

function drawGrid() {
  if (drawnWidth !== state.width) buildGrid();
  const value = state.value ?? 0n;

  const changed = [];
  for (const button of findAll('#bit-grid [data-bit]')) {
    const { bit } = button.dataset;
    const isSet = isBitSet(value, bit);
    button.textContent = isSet ? '1' : '0';
    button.setAttribute('aria-pressed', isSet);
    button.classList.remove('changed');
    if (drawnValue !== null && isSet !== isBitSet(drawnValue, bit)) changed.push(button);
  }
  animateChanges(changed);
  drawnValue = value;

  for (const nibble of findAll('#bit-grid .nibble')) {
    const digit = extractBits(value >> BigInt(4 * nibble.dataset.nibble), 3, 0);
    nibble.querySelector('b').textContent = formatHex(digit);
  }
  byId('bit-count').textContent = describeBits(state.value);
}

// ---------- Range ----------

/** The chosen bits as { high, low }, or null if the two fields don't hold bit numbers. */
function readRange() {
  const ends = ['range-from', 'range-to'].map((id) => byId(id).value.trim());
  if (!ends.every((end) => /^\d+$/.test(end) && Number(end) < state.width)) return null;
  const [from, to] = ends.map(Number);
  return { high: Math.max(from, to), low: Math.min(from, to) };
}

function readRangeValue() {
  const range = readRange();
  if (state.value === null || !range) return null;
  return extractBits(state.value, range.high, range.low);
}

function drawRange() {
  const range = readRange();
  const value = readRangeValue();
  const output = byId('range-value');

  byId('open-range').hidden = value === null;
  byId('clear-range').hidden = !byId('range-from').value && !byId('range-to').value;

  output.classList.toggle('hint', value === null);
  if (value !== null) {
    const binary = value.toString(2).padStart(range.high - range.low + 1, '0');
    output.textContent = `0x${formatHex(value)} = ${value} = 0b${binary}`;
  } else {
    output.textContent = range
      ? 'Enter a number first'
      : `Enter bit numbers from 0 to ${state.width - 1}`;
  }

  for (const label of findAll('[data-position]')) {
    const position = Number(label.dataset.position);
    const isInside = range !== null && position <= range.high && position >= range.low;
    label.classList.toggle('in-range', isInside);
  }
}

function setRange(high, low) {
  byId('range-from').value = high;
  byId('range-to').value = low;
  drawRange();
}

// ---------- Dragging ----------

let dragStart = null;
let hasDragged = false;

function bitUnderPointer(event) {
  const element = document
    .elementFromPoint(event.clientX, event.clientY)
    ?.closest('#bit-grid [data-bit], #bit-grid [data-position]');
  return element ? Number(element.dataset.bit ?? element.dataset.position) : null;
}

function connectDragging() {
  on('bit-grid', 'pointerdown', (event) => {
    hasDragged = false;
    dragStart = event.button === 0 ? bitUnderPointer(event) : null;
  });

  document.addEventListener('pointermove', (event) => {
    if (dragStart === null) return;
    const bit = bitUnderPointer(event);
    if (bit === null || (bit === dragStart && !hasDragged)) return;
    hasDragged = true;
    setRange(Math.max(bit, dragStart), Math.min(bit, dragStart));
  });

  const stopDragging = () => {
    dragStart = null;
    // The click that ends a drag comes next, and it mustn't flip a bit.
    setTimeout(() => {
      hasDragged = false;
    });
  };
  document.addEventListener('pointerup', stopDragging);
  document.addEventListener('pointercancel', stopDragging);
}

// ---------- Setting up ----------

export function setUpBits() {
  connectDragging();

  on('bit-grid', 'click', (event) => {
    const button = event.target.closest('[data-bit]');
    if (button && !hasDragged) flipBit(button.dataset.bit);
  });

  for (const id of ['range-from', 'range-to']) {
    on(id, 'input', drawRange);
    on(id, 'focus', () => byId(id).select());
  }
  on('clear-range', 'click', () => setRange('', ''));

  on('copy-range', 'click', (event) => {
    const value = readRangeValue();
    if (value === null) showToast('Enter a number and a bit range first.');
    else copyText((state.prefix ? '0x' : '') + formatHex(value), event.currentTarget);
  });

  on('open-range', 'click', () => {
    const value = readRangeValue();
    setRange('', '');
    openInConverter(value, widthFor(value, state.chosenWidth));
  });

  on('swap-bytes', 'click', () => {
    if (state.value === null) showToast('Enter a number first.');
    else if (state.width === 8) {
      showToast("8 bits is a single byte, so there's nothing to swap.");
    } else setNumber(swapBytes(state.value, state.width));
  });

  onNumberChange(() => {
    drawGrid();
    drawRange();
  });
}
