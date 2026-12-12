// The four number fields, their options, undo, and the width buttons.

import { writeLinkHash } from '../lib/links.js';
import {
  BASE_NAMES,
  WIDTHS,
  fitNumber,
  groupDigits,
  parseAnyNumber,
  parseNumber,
  swapBytes,
  toSigned,
  toUnsigned,
} from '../lib/numbers.js';
import {
  canUndo,
  endTyping,
  onNumberChange,
  setOption,
  state,
  undo,
  updateNumber,
} from '../state.js';
import {
  byId,
  connectChoices,
  copyText,
  findAll,
  formatFullHex,
  formatHex,
  on,
  onEnter,
  resizeFields,
  showToast,
} from './dom.js';
import { rememberNumber } from './recent.js';

export const HINT = 'Paste a number anywhere on the page.';
const TOO_LARGE = 'That number needs more than 128 bits.';

// `format` gives the digits of the current number, with no prefix.
const FIELDS = {
  'hex-input': { base: 16, prefix: '0x', format: () => formatHex(state.value) },
  'decimal-input': { base: 10, prefix: '', format: () => formatDecimal() },
  'binary-input': { base: 2, prefix: '0b', format: () => state.value.toString(2) },
  'little-endian-input': {
    base: 16,
    prefix: '0x',
    format: () => formatFullHex(swapBytes(state.value, state.width), state.width),
  },
};

const signedOrNot = (value, width) => (state.signed ? toSigned(value, width) : value);
const formatDecimal = () => signedOrNot(state.value, state.width).toString();

function fieldText(id) {
  if (state.value === null) return '';
  const { base, prefix, format } = FIELDS[id];
  return prefix + (base === 2 ? groupDigits(format()) : format());
}

export function showMessage(text, { isError = false } = {}) {
  byId('converter-message').textContent = text;
  byId('converter-message').classList.toggle('error', isError);
}

// ---------- Changing the number ----------

export function setNumber(value, { width = state.width, signed = state.signed } = {}) {
  updateNumber({ value, width, signed });
  showMessage(HINT);
}

/** Show a result from another tool. */
export function openInConverter(value, width) {
  setNumber(value, { width });
  rememberNumber();
  byId('converter').scrollIntoView();
  showToast(`Opened 0x${formatHex(value)} in the converter`);
}

function setWidth(width) {
  let message = HINT;
  let { value } = state;

  if (value !== null) {
    const before = signedOrNot(value, state.width);
    value = toUnsigned(before, width);
    if (signedOrNot(value, width) !== before) {
      message = `The number didn't fit, so only its lowest ${width} bits were kept.`;
      showToast(message);
    }
  }
  updateNumber({ value, width, chosenWidth: width });
  showMessage(message);
}

/** Whether the number would keep every bit at this width. */
function fitsWidth(width) {
  if (state.value === null) return true;
  const shown = signedOrNot(state.value, state.width);
  return signedOrNot(toUnsigned(shown, width), width) === shown;
}

/** Move to the next width the number fits, going back to the smallest after the largest. */
function cycleWidth() {
  const widths = WIDTHS.filter(fitsWidth);
  setWidth(widths[(widths.indexOf(state.width) + 1) % widths.length]);
}

/** Read pasted text as a number in any base, and say so if it isn't one. */
export function pasteNumber(text) {
  const parsed = parseAnyNumber(text);
  if (parsed.incomplete || parsed.error) {
    showToast("That doesn't look like a number.");
    return;
  }
  const fitted = fitTyped(parsed);
  if (!fitted) {
    showToast(TOO_LARGE);
    return;
  }
  updateNumber(fitted);
  rememberNumber();
  showMessage(`Pasted as ${BASE_NAMES[parsed.base]}.`);
  showToast(`Pasted as ${BASE_NAMES[parsed.base]}`);
}

const fitTyped = ({ value, base }) =>
  fitNumber(value, { base, signed: state.signed, minimum: state.chosenWidth });

// ---------- Typing in a field ----------

function clearNumber(source) {
  updateNumber({ value: null, width: state.chosenWidth }, source);
}

function rejectTyping(id, error) {
  clearNumber(id);
  byId(id).setAttribute('aria-invalid', 'true');
  showMessage(error, { isError: true });
}

/** Little endian depends on how many digits are typed, since leading zeros count. */
function readLittleEndian(id, text, { value, base }) {
  const digits = text
    .replace(/[\s_,]/g, '')
    .replace(/^0x/i, '')
    .replace(/[ul]+$/i, '');
  const width = WIDTHS.find(
    (candidate) => candidate >= state.chosenWidth && candidate >= digits.length * 4,
  );
  if (!width || base !== 16 || /^\s*[+-]/.test(text)) {
    rejectTyping(id, 'Use up to 32 hex digits here.');
    return;
  }
  updateNumber({ value: swapBytes(value, width), width }, id);
  showMessage(HINT);
}

function readField(id) {
  const text = byId(id).value;
  const parsed = parseNumber(text, FIELDS[id].base);

  if (parsed.incomplete) {
    clearNumber(id);
    showMessage(HINT);
    return;
  }
  if (parsed.error) {
    rejectTyping(id, parsed.error);
    return;
  }
  if (id === 'little-endian-input') {
    readLittleEndian(id, text, parsed);
    return;
  }

  const fitted = fitTyped(parsed);
  if (!fitted) {
    rejectTyping(id, TOO_LARGE);
    return;
  }
  updateNumber(fitted, id);

  const mayBeBinary = id === 'hex-input' && /^\s*0b[01\s_]+$/i.test(text);
  showMessage(
    mayBeBinary
      ? 'Read as hex digits. If this is binary, put it in the Binary box.'
      : HINT,
  );
}

function connectField(id) {
  const field = byId(id);
  const tidy = () => {
    if (state.value !== null) field.value = fieldText(id);
  };

  field.addEventListener('input', () => readField(id));
  field.addEventListener('focus', () => field.select());
  field.addEventListener('change', rememberNumber);
  field.addEventListener('blur', () => {
    tidy();
    resizeFields();
  });
  onEnter(field, () => {
    tidy();
    rememberNumber();
    field.select();
    resizeFields();
  });
}

async function copyField(id, button) {
  if (state.value === null) {
    showToast('Enter a number first.');
    return;
  }
  const { prefix, format } = FIELDS[id];
  if (await copyText((state.prefix ? prefix : '') + format(), button)) rememberNumber();
}

function copyLink(button) {
  if (state.value === null) {
    showToast('Enter a number first.');
    return;
  }
  const page = location.href.replace(/#.*$/, '');
  copyText(page + writeLinkHash(state), button);
}

// ---------- Setting up ----------

export function setUpConverter() {
  for (const id of Object.keys(FIELDS)) connectField(id);
  for (const button of findAll('[data-copy-field]')) {
    button.addEventListener('click', () => copyField(button.dataset.copyField, button));
  }

  const options = {
    signed: 'signed-option',
    prefix: 'prefix-option',
    uppercase: 'uppercase-option',
  };
  for (const [name, id] of Object.entries(options)) {
    on(id, 'change', () => setOption(name, byId(id).checked));
  }

  on('clear-number', 'click', () => {
    clearNumber();
    showMessage(HINT);
    byId('decimal-input').focus();
  });

  // Moving to another field ends a run of typing, so undo can stop there.
  document.addEventListener('focusin', endTyping);
  const undoButtons = findAll('[data-undo]');
  for (const button of undoButtons) {
    button.addEventListener('click', () => {
      if (!undo()) return;
      showMessage(HINT);
      showToast(state.value === null ? 'Undone' : `Back to 0x${formatHex(state.value)}`);
    });
  }

  const markWidth = connectChoices('data-width', (width) => setWidth(Number(width)));
  on('little-endian-width', 'click', cycleWidth);
  on('copy-link', 'click', (event) => copyLink(event.currentTarget));

  onNumberChange((source) => {
    for (const id of Object.keys(FIELDS)) {
      if (id !== source) byId(id).value = fieldText(id);
      byId(id).removeAttribute('aria-invalid');
    }
    for (const [name, id] of Object.entries(options)) byId(id).checked = state[name];
    for (const button of undoButtons) button.disabled = !canUndo();
    markWidth(state.width);

    const widthSwitch = byId('little-endian-width');
    widthSwitch.textContent = `at ${state.width} bits`;
    widthSwitch.setAttribute(
      'aria-label',
      `Little endian is shown at ${state.width} bits. Change the size`,
    );
    byId('bits-summary').textContent =
      state.value === null ? '' : `0x${formatHex(state.value)} = ${formatDecimal()}`;
  });
}
