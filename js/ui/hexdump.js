// The Hex dump panel: reads what's pasted and shows it as a table of words.
// The editable text under the table is in dump-text-editor.js.

import { isPrintable } from '../lib/bytes.js';
import { toPlainText } from '../lib/dump-text.js';
import {
  formatDump,
  formatPlainHex,
  parseDump,
  parsePlainHex,
  swapGroups,
} from '../lib/hexdump.js';
import { WIDTHS } from '../lib/numbers.js';
import {
  DUMP_FORMATS,
  loadPanel,
  onFormatChange,
  savePanel,
  saveSettings,
  state,
} from '../state.js';
import { setNumber } from './converter.js';
import {
  applyCase,
  byId,
  connectChoices,
  copyText,
  escapeHtml,
  formatByte,
  formatFullHex,
  formatHex,
  on,
  plural,
  showToast,
} from './dom.js';
import { connectHighlighting } from './dump-highlight.js';
import { getEditorParts, recolorEditor, setUpEditor, showInEditor } from './dump-text-editor.js';
import { rememberNumber } from './recent.js';

const WORD_SIZES = [16, 32, 64];
const SWAP_SIZES = [0, 16, 32];
const BYTES_PER_ROW = 16;
const MAX_SAVED_LENGTH = 500_000;

const samples = { auto: '', plain: '48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21' };

let chosenWordSize = null; // null picks a size from how the dump is written
let swapSize = 0;
let cleared = null; // the input before Clear, to bring back
let beforeEdits = null; // the input before its text was first edited
let layout = null; // how the input was written, kept while its text is edited
let copied = { text: '', hex: '' }; // what the copy buttons give
let markFormat;
let markWordSize;
let markSwap;

const input = () => byId('dump-input');

function savePanelState() {
  const text = input().value;
  savePanel('hexdump', {
    text: text.length > MAX_SAVED_LENGTH ? null : text,
    format: state.dumpFormat,
    wordSize: chosenWordSize,
    swapSize,
  });
}

function loadPanelState() {
  const saved = loadPanel('hexdump');
  if (DUMP_FORMATS.includes(saved.format)) state.dumpFormat = saved.format;
  if (WORD_SIZES.includes(saved.wordSize)) chosenWordSize = saved.wordSize;
  if (SWAP_SIZES.includes(saved.swapSize)) swapSize = saved.swapSize;
  input().value = typeof saved.text === 'string' ? saved.text : samples[state.dumpFormat];
}

// ---------- Table ----------

const toAscii = (bytes) =>
  bytes.map((byte) => (isPrintable(byte) ? String.fromCharCode(byte) : '.')).join('');

/**
 * `position` counts bytes from the start of the whole table. It links each word
 * to the same bytes in the text below.
 */
function wordCell(bytes, offset, position) {
  if (!bytes.length) return '<td></td>';
  const word = bytes.map(formatByte).join('');
  return `
    <td>
      <button data-word="${word}" data-start="${position}" data-end="${position + bytes.length}"
        aria-label="Load ${word} from offset 0x${formatHex(offset)}">${word}</button>
    </td>`;
}

function tableRow(bytes, offset, position, wordBytes) {
  let cells = '';
  for (let i = 0; i < BYTES_PER_ROW; i += wordBytes) {
    cells += wordCell(bytes.slice(i, i + wordBytes), offset + BigInt(i), position + i);
  }
  return `
    <tr>
      <td class="mono">${formatFullHex(offset, 16)}</td>
      ${cells}
      <td class="ascii">${escapeHtml(toAscii(bytes))}</td>
    </tr>`;
}

function tableHtml(segments, wordBytes) {
  if (!segments.length) return '';

  let rows = '';
  let position = 0;
  for (const { offset, bytes } of segments) {
    for (let i = 0; i < bytes.length; i += BYTES_PER_ROW) {
      const row = bytes.slice(i, i + BYTES_PER_ROW);
      rows += tableRow(row, offset + BigInt(i), position + i, wordBytes);
    }
    position += bytes.length;
  }

  let headings = '';
  for (let i = 0; i < BYTES_PER_ROW; i += wordBytes) {
    headings += `<th class="mono">+${formatHex(i)}</th>`;
  }
  return `
    <table>
      <thead><tr><th>Offset</th>${headings}<th>ASCII</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

// ---------- Message ----------

/** "lines 1, 2, 3", naming at most six. */
function listLines(numbers) {
  const shown = numbers.slice(0, 6).join(', ');
  const rest = numbers.length > 6 ? ` and ${numbers.length - 6} more` : '';
  return `${numbers.length > 1 ? 'lines' : 'line'} ${shown}${rest}`;
}

function describeEmpty() {
  const isPlain = state.dumpFormat === 'plain';
  if (!input().value.trim()) {
    return isPlain
      ? 'Paste hex values to see them as words and text.'
      : 'Paste a dump to see its words.';
  }
  return isPlain
    ? 'No hex values found. Try something like 48 65 6c 6c 6f.'
    : 'No hex words found. Try something like 0000: 4865 6c6c.';
}

function describeDump(dump, wordSize) {
  const { segments, skippedLines, partialLines, ignored = [], paddedCount = 0 } = dump;
  const wordBytes = wordSize / 8;
  const wordCount = segments.reduce(
    (count, { bytes }) => count + Math.ceil(bytes.length / wordBytes),
    0,
  );

  const sentences = [
    `${plural(wordCount, 'word')}, ${plural(dump.byteCount, 'byte')}.`,
    'Click a word to load it into the converter.',
  ];
  if (segments.some(({ bytes }) => bytes.length % wordBytes)) {
    sentences.push(`The last word is shorter than ${wordSize} bits.`);
  }
  if (skippedLines.length) sentences.push(`Skipped ${listLines(skippedLines)}.`);
  if (partialLines.length) {
    sentences.push(
      `Stopped early on ${listLines(partialLines)}, where something isn't whole hex bytes.`,
    );
  }
  if (dump.offsetBase === 8) sentences.push('Its offsets count in octal. Here they are in hex.');
  if (dump.offsetBase === 10) {
    sentences.push('Its offsets count in decimal. Here they are in hex.');
  }
  if (dump.repeatedBytes) {
    sentences.push(`Put back ${plural(dump.repeatedBytes, 'byte')} that * left out.`);
  }
  if (dump.wrongChecksums?.length) {
    sentences.push(`The checksum is wrong on ${listLines(dump.wrongChecksums)}.`);
  }
  if (paddedCount) {
    sentences.push(
      `Added a leading 0 to ${plural(paddedCount, 'value')} with an odd number of digits.`,
    );
  }
  if (ignored.length) {
    const rest = ignored.length > 4 ? ` and ${ignored.length - 4} more` : '';
    sentences.push(`Skipped ${ignored.slice(0, 4).join(' ')}${rest}, not hex.`);
  }
  if (dump.truncated) sentences.push('Only the first 8 KB is shown.');
  return sentences.join(' ');
}

// ---------- Drawing ----------

const readInput = () =>
  (state.dumpFormat === 'plain' ? parsePlainHex : parseDump)(input().value);

function pickWordSize({ valueBits }) {
  if (chosenWordSize) return chosenWordSize;
  return valueBits > 8 ? valueBits : 32; // single bytes are easier to read in fours
}

function drawControls(hasBytes) {
  if (input().value) cleared = null;
  byId('copy-dump-hex').disabled = !hasBytes;
  byId('clear-dump').disabled = !input().value && !cleared;
  byId('clear-dump').textContent = cleared ? 'Undo clear' : 'Clear';
  byId('dump-text-section').hidden = !hasBytes && !beforeEdits;
  byId('undo-text-edits').hidden = !beforeEdits;
}

/** With `keepEditor` the text boxes stay as they are, because someone is typing in one. */
function drawDump({ keepEditor = false } = {}) {
  savePanelState();

  const dump = readInput();
  const wordSize = pickWordSize(dump);
  const wordBytes = wordSize / 8;
  const segments = dump.segments.map(({ offset, bytes }) => ({
    offset,
    bytes: swapGroups(bytes, swapSize / 8),
  }));
  const hasBytes = segments.length > 0;

  markFormat(state.dumpFormat);
  markWordSize(wordSize);
  markSwap(swapSize);

  byId('word-table').innerHTML = tableHtml(segments, wordBytes);
  byId('dump-message').textContent = hasBytes
    ? describeDump(dump, wordSize)
    : describeEmpty();
  byId('dump-message').classList.toggle('error', !hasBytes && input().value.trim() !== '');
  drawControls(hasBytes);

  copied = {
    text: segments.map(({ bytes }) => toPlainText(bytes)).join('\n'),
    hex: segments.map(({ bytes }) => bytes.map(formatByte).join(' ')).join('\n'),
  };

  if (!beforeEdits) {
    layout = {
      valueBytes: Math.max(1, dump.valueBits / 8),
      hasOffsets: dump.hasOffsets,
      isMultiline: input().value.trim().includes('\n'),
    };
  }

  // If all the text was deleted, keep an empty box so more can be typed.
  const parts =
    beforeEdits && !hasBytes
      ? [{ offset: getEditorParts()[0]?.offset ?? 0n, bytes: [] }]
      : segments;
  if (keepEditor) recolorEditor(parts, wordBytes);
  else showInEditor(parts, { wordBytes, isReadOnly: dump.truncated });
}

// ---------- Editing the text ----------

/** Write the edited bytes back into the input, the way it was written before. */
function applyEdits(parts, wordBytes) {
  beforeEdits ??= { text: input().value, wordSize: chosenWordSize };
  chosenWordSize = wordBytes * 8;

  const segments = parts
    .map(({ offset, bytes }) => ({ offset, bytes: swapGroups(bytes, swapSize / 8) }))
    .filter(({ bytes }) => bytes.length);
  const { valueBytes, hasOffsets, isMultiline } = layout;
  const text =
    state.dumpFormat === 'plain'
      ? formatPlainHex(segments, { valueBytes, multiline: isMultiline })
      : formatDump(segments, { valueBytes, withOffsets: hasOffsets });

  input().value = applyCase(text);
  drawDump({ keepEditor: true });
}

function undoEdits() {
  input().value = beforeEdits.text;
  chosenWordSize = beforeEdits.wordSize;
  beforeEdits = null;
  drawDump();
  showToast('Edits undone');
}

// ---------- Controls ----------

function setFormat(format) {
  if (input().value === samples[state.dumpFormat]) input().value = samples[format];
  state.dumpFormat = format;
  chosenWordSize = null;
  beforeEdits = null;
  drawDump();
  saveSettings();
}

export function pasteDump(text) {
  input().value = text;
  setFormat('auto');
  byId('hex-dump').scrollIntoView();
  showToast('Pasted into Hex dump');
}

function clearOrRestore() {
  beforeEdits = null;
  if (cleared) {
    input().value = cleared.text;
    chosenWordSize = cleared.wordSize;
  } else {
    cleared = { text: input().value, wordSize: chosenWordSize };
    input().value = '';
    chosenWordSize = null;
    input().focus();
  }
  drawDump();
}

function loadWord(button) {
  for (const other of byId('word-table').querySelectorAll('[aria-pressed]')) {
    other.removeAttribute('aria-pressed');
  }
  button.setAttribute('aria-pressed', 'true');

  const { word } = button.dataset;
  const width = WIDTHS.find((bits) => bits >= word.length * 4);
  setNumber(BigInt(`0x${word}`), { width });
  rememberNumber();
  showToast(`Loaded 0x${word} into the converter`);
}

export function setUpHexDump() {
  samples.auto = input().defaultValue;
  loadPanelState();

  markFormat = connectChoices('data-dump-format', setFormat);
  markWordSize = connectChoices('data-word-size', (size) => {
    chosenWordSize = Number(size);
    drawDump();
  });
  markSwap = connectChoices('data-swap-size', (size) => {
    swapSize = Number(size);
    drawDump();
  });

  input().addEventListener('input', () => {
    chosenWordSize = null;
    beforeEdits = null;
    drawDump();
  });
  on('clear-dump', 'click', clearOrRestore);
  on('copy-dump-hex', 'click', (event) => copyText(copied.hex, event.currentTarget));
  on('copy-dump-text', 'click', (event) => copyText(copied.text, event.currentTarget));
  on('undo-text-edits', 'click', undoEdits);
  on('word-table', 'click', (event) => {
    const button = event.target.closest('[data-word]');
    if (button) loadWord(button);
  });

  setUpEditor({ onEdit: applyEdits, hasEdits: () => beforeEdits !== null });
  connectHighlighting();

  onFormatChange(drawDump);
  drawDump();
}
