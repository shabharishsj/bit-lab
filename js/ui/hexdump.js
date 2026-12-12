// The Hex dump card: reads what's pasted or opened. The table of words is in
// word-table.js and the editable text under it is in dump-text-editor.js.

import { findDumpText } from '../lib/dump-files.js';
import { toPlainText } from '../lib/dump-text.js';
import {
  formatDump,
  formatPlainHex,
  parseDump,
  parsePlainHex,
  swapGroups,
} from '../lib/hexdump.js';
import { WIDTHS } from '../lib/numbers.js';
import { formatSize } from '../lib/sizes.js';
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
  formatByte,
  on,
  plural,
  showToast,
} from './dom.js';
import { connectHighlighting } from './dump-highlight.js';
import {
  MAX_TEXT_BYTES,
  getEditorParts,
  recolorEditor,
  setUpEditor,
  showInEditor,
} from './dump-text-editor.js';
import { setUpFileDrop } from './file-drop.js';
import { rememberNumber } from './recent.js';
import { clearPressedWord, pressWord, setUpWordTable, showWords } from './word-table.js';

const WORD_SIZES = [16, 32, 64];
const SWAP_SIZES = [0, 16, 32];
const MAX_SAVED_LENGTH = 500_000;
const MAX_FILE_BYTES = 4 * 1024 * 1024;

const samples = { auto: '', plain: '48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21' };

let chosenWordSize = null; // null picks a size from how the dump is written
let swapSize = 0;
let cleared = null; // the input before Clear, to bring back
let beforeEdits = null; // the input before its text was first edited
let layout = null; // how the input was written, kept while its text is edited
let file = null; // an open file that's too long for the input, as { name, size, bytes }
let shownSegments = []; // the bytes in the table, for the copy buttons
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
  if (dump.truncated) {
    sentences.push(`Only the first ${formatSize(BigInt(dump.byteCount))} is shown.`);
  }
  return sentences.join(' ');
}

// ---------- Drawing ----------

function readInput() {
  if (!file) return (state.dumpFormat === 'plain' ? parsePlainHex : parseDump)(input().value);
  return {
    segments: [{ offset: 0n, bytes: file.bytes }],
    byteCount: file.bytes.length,
    valueBits: 8,
    hasOffsets: true,
    truncated: file.size > file.bytes.length,
    skippedLines: [],
    partialLines: [],
  };
}

/** The first bytes of a long dump, for showing as text. */
function firstBytes(segments, count) {
  const first = [];
  for (const { offset, bytes } of segments) {
    if (count <= 0) break;
    first.push({ offset, bytes: Array.from(bytes.slice(0, count)) });
    count -= bytes.length;
  }
  return first;
}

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

  // A long file takes the place of the input.
  input().hidden = Boolean(file);
  byId('clear-dump').hidden = Boolean(file);
  byId('dump-format-choices').hidden = Boolean(file);
  byId('open-file').hidden = !file;
  if (file) {
    byId('open-file-name').textContent = file.name;
    byId('open-file-size').textContent = formatSize(BigInt(file.size));
  }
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

  showWords(segments, wordBytes);
  byId('dump-message').textContent = hasBytes
    ? describeDump(dump, wordSize)
    : describeEmpty();
  byId('dump-message').classList.toggle('error', !hasBytes && input().value.trim() !== '');
  drawControls(hasBytes);

  shownSegments = segments;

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
  const isTooLong = dump.byteCount > MAX_TEXT_BYTES;
  if (keepEditor) recolorEditor(parts, wordBytes);
  else {
    showInEditor(isTooLong ? firstBytes(parts, MAX_TEXT_BYTES) : parts, {
      wordBytes,
      isReadOnly: isTooLong,
    });
  }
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
  clearPressedWord();
  drawDump();
  saveSettings();
}

export function pasteDump(text) {
  file = null;
  input().value = text;
  setFormat('auto');
  byId('hex-dump').scrollIntoView();
  showToast('Pasted into Hex dump');
}

/** Show a file: as a dump if it holds one as text, or else its own bytes. */
async function openFile(opened) {
  let bytes;
  try {
    bytes = new Uint8Array(await opened.slice(0, MAX_FILE_BYTES).arrayBuffer());
  } catch {
    showToast(`${opened.name} can't be opened. Is it a folder?`); // browsers pass those on too
    return;
  }
  if (!bytes.length) {
    showToast(`${opened.name} is empty`);
    return;
  }

  const dumpText = findDumpText(bytes);
  file = null;
  if (dumpText !== null) {
    input().value = dumpText;
  } else if (bytes.length <= MAX_TEXT_BYTES) {
    const segments = [{ offset: 0n, bytes: Array.from(bytes) }];
    input().value = applyCase(formatDump(segments, { valueBytes: 2, withOffsets: true }));
  } else {
    file = { name: opened.name, size: opened.size, bytes };
  }
  setFormat('auto');
  byId('hex-dump').scrollIntoView();
  showToast(dumpText === null ? `Opened ${opened.name}` : `Opened the dump in ${opened.name}`);
}

function closeFile() {
  file = null;
  setFormat(state.dumpFormat);
}

function clearOrRestore() {
  beforeEdits = null;
  clearPressedWord();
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
  const { word } = button.dataset;
  pressWord(button);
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
    clearPressedWord();
    drawDump();
  });
  on('clear-dump', 'click', clearOrRestore);
  on('copy-dump-hex', 'click', (event) => {
    const lines = shownSegments.map(({ bytes }) => Array.from(bytes, formatByte).join(' '));
    copyText(lines.join('\n'), event.currentTarget);
  });
  on('copy-dump-text', 'click', (event) => {
    const lines = shownSegments.map(({ bytes }) => toPlainText(Array.from(bytes)));
    copyText(lines.join('\n'), event.currentTarget);
  });
  on('close-file', 'click', closeFile);
  on('undo-text-edits', 'click', undoEdits);
  on('word-table', 'click', (event) => {
    const button = event.target.closest('[data-word]');
    if (button) loadWord(button);
  });

  setUpEditor({ onEdit: applyEdits, hasEdits: () => beforeEdits !== null });
  connectHighlighting();
  setUpWordTable();
  setUpFileDrop(openFile);

  onFormatChange(drawDump);
  drawDump();
}
