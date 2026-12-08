// Fields that read the number another way: as ASCII text, an IPv4, IPv6 or MAC
// address, or a size in bytes. Typing in any of them sets the number.
//
// To add one, give it an entry in READINGS and put its field, note and Copy
// button in index.html, with the ids <kind>-input and <kind>-note. The field
// can go in any card: Size, for example, is in Convert.

import {
  formatAscii,
  formatIpv4,
  formatIpv6,
  formatMac,
  parseAscii,
  parseIpv4,
  parseIpv6,
  parseMac,
  printableText,
  significantBytes,
} from '../lib/addresses.js';
import { isPrintable } from '../lib/bytes.js';
import { maxValue, widthFor } from '../lib/numbers.js';
import { formatBytes, formatNearbyUnits, formatSize, parseSize } from '../lib/sizes.js';
import { onNumberChange, state, updateNumber } from '../state.js';
import { makeAsciiInput } from './ascii-input.js';
import { HINT, showMessage } from './converter.js';
import {
  byId,
  copyText,
  findAll,
  formatByte,
  on,
  onEnter,
  resizeFields,
  showToast,
} from './dom.js';
import { rememberNumber } from './recent.js';

// Each reading has:
//   parse    text to a number, or null if the text can't be read
//   format   a number to text for the field
//   bits     the most bits a number can have and still be shown
//   width    the width to give a number typed here
//   help     shown when what's typed can't be read
// and, if it needs them:
//   name     for the "too long" note, such as "IPv4"
//   copied   what Copy gives, when it differs from what's shown
//   note     a line under the field for a given number
const READINGS = {
  ascii: {
    bits: 128,
    parse: parseAscii,
    format: (value) => formatAscii(value, formatByte),
    copied: printableText,
    width: (value) => widthFor(value, state.chosenWidth),
    help: 'Use up to 16 English letters, digits, spaces or symbols',
    note: (value) =>
      significantBytes(value).every(isPrintable)
        ? ''
        : 'A boxed value is a byte with no letter or symbol. Copy leaves it out.',
  },
  ipv4: {
    name: 'IPv4',
    bits: 32,
    parse: parseIpv4,
    format: formatIpv4,
    width: () => 32,
    help: 'Type a full address, such as 192.168.1.100',
  },
  ipv6: {
    name: 'IPv6',
    bits: 128,
    parse: parseIpv6,
    format: formatIpv6,
    width: (value) => widthFor(value, Math.max(32, state.chosenWidth)),
    help: 'Type a full address, such as 2001:db8::1',
    note: (value) => (value > maxValue(64) ? '' : 'Your number is the end of the address'),
  },
  mac: {
    name: 'a MAC address',
    bits: 48,
    parse: (text) => parseMac(text, { allowPlain: true }),
    format: (value) => formatMac(value, formatByte),
    width: () => 64,
    help: 'Type six pairs, such as 00:1a:2b:3c:4d:5e',
  },
  size: {
    bits: 128,
    parse: parseSize,
    format: formatSize,
    // Exact bytes, so a copied size never loses anything to rounding.
    copied: formatBytes,
    width: (value) => widthFor(value, state.chosenWidth),
    help: 'Type a size, such as 4 KB or 1.5 TB, in whole bytes',
    note: (value) =>
      `${formatBytes(value)}: ${formatNearbyUnits(value).join(', ')}`,
  },
};

const inputOf = (kind) => byId(`${kind}-input`);
const noteOf = (kind) => byId(`${kind}-note`);

const examples = {};

function drawReading(kind, source) {
  const { name, bits, format, note } = READINGS[kind];
  const { value } = state;
  const input = inputOf(kind);
  const isTooLong = value !== null && value > maxValue(bits);

  if (input.id !== source) input.value = value === null || isTooLong ? '' : format(value);
  input.removeAttribute('aria-invalid');
  input.placeholder = isTooLong ? 'Out of range' : examples[kind];

  let text = '';
  if (isTooLong) {
    const length = value.toString(2).length;
    text = `This number is ${length} bits long. The limit for ${name} is ${bits}.`;
  } else if (value !== null) {
    text = note?.(value) ?? '';
  }
  noteOf(kind).textContent = text;
  noteOf(kind).classList.remove('error');
}

function drawReadings(source = null) {
  for (const kind of Object.keys(READINGS)) drawReading(kind, source);
}

/** Set the number from a reading. `source` is the id of the field it was typed in. */
export function loadReading(kind, value, source = null) {
  const width = value === null ? state.chosenWidth : READINGS[kind].width(value);
  updateNumber({ value, width }, source);
}

function readInput(kind) {
  const input = inputOf(kind);
  const isAscii = kind === 'ascii';
  const text = isAscii ? input.value : input.value.trim(); // spaces are text too
  const value = READINGS[kind].parse(text);

  if (value !== null || (isAscii && !text)) {
    loadReading(kind, value, input.id);
    showMessage(HINT);
    return;
  }
  input.setAttribute('aria-invalid', 'true');
  noteOf(kind).textContent = READINGS[kind].help;
  noteOf(kind).classList.add('error');
  resizeFields();
}

function copyReading(kind, button) {
  const { value } = state;
  if (value === null) {
    showToast('Enter a number first.');
    return;
  }
  if (value > maxValue(READINGS[kind].bits)) {
    showToast("Out of range, so there's nothing to copy.");
    return;
  }
  const text = (READINGS[kind].copied ?? READINGS[kind].format)(value);
  if (text) copyText(text, button);
  else showToast("There's no text to copy.");
}

export function setUpReadings() {
  makeAsciiInput(byId('ascii-input'));

  for (const kind of Object.keys(READINGS)) {
    const input = inputOf(kind);
    examples[kind] = input.placeholder;

    input.addEventListener('input', () => readInput(kind));
    input.addEventListener('focus', () => input.select());
    input.addEventListener('change', () => {
      if (!input.hasAttribute('aria-invalid')) rememberNumber();
    });
    input.addEventListener('blur', () => {
      drawReadings();
      resizeFields();
    });
    onEnter(input, () => input.blur());
  }

  // A label only focuses real form fields by itself.
  on('ascii-label', 'click', () => {
    byId('ascii-input').focus();
    byId('ascii-input').select();
  });

  for (const button of findAll('[data-copy-reading]')) {
    button.addEventListener('click', () => copyReading(button.dataset.copyReading, button));
  }

  onNumberChange(drawReadings);
}
