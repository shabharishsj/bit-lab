// The number read as text, as an address or as a size. Typing in any of these sets the number.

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
import { byId, copyText, formatByte, on, onEnter, resizeFields, showToast } from './dom.js';
import { rememberNumber } from './recent.js';

// `name` is for messages. `bits` is the most a number can have to be shown.
// `width` picks the size a typed value is given.
const MEANINGS = {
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
      `${formatBytes(value)}: ${formatNearbyUnits(value).join(', ')}. 1 KB is 1024 bytes.`,
  },
};

const inputOf = (kind) => byId(`${kind}-input`);
const noteOf = (kind) => byId(`${kind}-note`);

const examples = {};

function drawMeaning(kind, source) {
  const { name, bits, format, note } = MEANINGS[kind];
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

function drawMeanings(source = null) {
  for (const kind of Object.keys(MEANINGS)) drawMeaning(kind, source);
}

/** Set the number from an address or text. `source` is the field it's typed in. */
export function loadMeaning(kind, value, source = null) {
  const width = value === null ? state.chosenWidth : MEANINGS[kind].width(value);
  updateNumber({ value, width }, source);
}

function readInput(kind) {
  const input = inputOf(kind);
  const isAscii = kind === 'ascii';
  const text = isAscii ? input.value : input.value.trim(); // spaces are text too
  const value = MEANINGS[kind].parse(text);

  if (value !== null || (isAscii && !text)) {
    loadMeaning(kind, value, input.id);
    showMessage(HINT);
    return;
  }
  input.setAttribute('aria-invalid', 'true');
  noteOf(kind).textContent = MEANINGS[kind].help;
  noteOf(kind).classList.add('error');
  resizeFields();
}

function copyMeaning(kind, button) {
  const { value } = state;
  if (value === null) {
    showToast('Enter a number first.');
    return;
  }
  if (value > maxValue(MEANINGS[kind].bits)) {
    showToast("Out of range, so there's nothing to copy.");
    return;
  }
  const text = (MEANINGS[kind].copied ?? MEANINGS[kind].format)(value);
  if (text) copyText(text, button);
  else showToast("There's no text to copy.");
}

export function setUpMeanings() {
  makeAsciiInput(byId('ascii-input'));

  for (const kind of Object.keys(MEANINGS)) {
    const input = inputOf(kind);
    examples[kind] = input.placeholder;

    input.addEventListener('input', () => readInput(kind));
    input.addEventListener('focus', () => input.select());
    input.addEventListener('change', () => {
      if (!input.hasAttribute('aria-invalid')) rememberNumber();
    });
    input.addEventListener('blur', () => {
      drawMeanings();
      resizeFields();
    });
    onEnter(input, () => input.blur());
  }

  // A label only focuses real form fields by itself.
  on('ascii-label', 'click', () => {
    byId('ascii-input').focus();
    byId('ascii-input').select();
  });

  on('meaning-list', 'click', (event) => {
    const button = event.target.closest('[data-copy-meaning]');
    if (button) copyMeaning(button.dataset.copyMeaning, button);
  });

  onNumberChange(drawMeanings);
}
