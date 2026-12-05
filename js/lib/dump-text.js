// Bytes as text that can be edited and turned back into the same bytes.
//
// A byte with no letter or symbol is shown as a dot. So that editing around it
// doesn't lose its value, each dot is followed by an invisible character, a
// Unicode variation selector, that says which byte it stands for.

import { isPrintable } from './bytes.js';

const DOT = '·';
const TAB = 9;
const NEWLINE = 10;
const RETURN = 13;

// Unicode has two blocks of selectors: 240 in the first, 16 in the second.
const SELECTORS = 0xe0100;
const MORE_SELECTORS = 0xfe00;
const FIRST_COUNT = 240;

const HIDDEN_BYTE = /·([\ufe00-\ufe0f]|[\u{e0100}-\u{e01ef}])/gu;

const hideByte = (byte) =>
  DOT +
  String.fromCodePoint(
    byte < FIRST_COUNT ? SELECTORS + byte : MORE_SELECTORS + byte - FIRST_COUNT,
  );

function revealByte(codePoint) {
  if (codePoint >= SELECTORS && codePoint < SELECTORS + FIRST_COUNT) {
    return codePoint - SELECTORS;
  }
  if (codePoint >= MORE_SELECTORS && codePoint < MORE_SELECTORS + 16) {
    return codePoint - MORE_SELECTORS + FIRST_COUNT;
  }
  return null;
}

/** Replace every hidden byte with `replacement`, for copying or showing. */
export const replaceHiddenBytes = (text, replacement) =>
  text.replace(HIDDEN_BYTE, replacement);

/**
 * Which bytes to show as characters. A newline counts only at the end of some
 * text, because a lone 0a in binary data isn't a line break.
 */
function findReadable(bytes) {
  const readable = [];
  bytes.forEach((byte, i) => {
    const endsText =
      i > 0 && (readable[i - 1] || (bytes[i - 1] === RETURN && Boolean(readable[i - 2])));
    readable[i] = byte === TAB || isPrintable(byte) || (byte === NEWLINE && endsText);
  });
  return readable;
}

/** Text to edit, with every byte kept. */
export const toEditableText = (bytes, readable = findReadable(bytes)) =>
  bytes
    .map((byte, i) => (readable[i] ? String.fromCharCode(byte) : hideByte(byte)))
    .join('');

/** Text to copy: dots for bytes that aren't text, and no return before a newline. */
export const toPlainText = (bytes, readable = findReadable(bytes)) =>
  bytes
    .map((byte, i) => {
      if (readable[i]) return String.fromCharCode(byte);
      const isLineEnding = byte === RETURN && bytes[i + 1] === NEWLINE && readable[i + 1];
      return isLineEnding ? '' : '.';
    })
    .join('');

/**
 * Turn edited text back into bytes. Returns { bytes, readable }, where
 * `readable` says which bytes were typed as characters, or null if the text
 * has anything outside ASCII.
 */
export function parseEditableText(text) {
  const bytes = [];
  const readable = [];
  const characters = [...text];

  for (let i = 0; i < characters.length; i++) {
    const character = characters[i];
    if (character === DOT) {
      const byte = revealByte(characters[++i]?.codePointAt(0));
      if (byte === null) return null;
      bytes.push(byte);
      readable.push(false);
      continue;
    }
    const code = character.codePointAt(0);
    if (code !== TAB && code !== NEWLINE && !isPrintable(code)) return null;
    bytes.push(code);
    readable.push(true);
  }
  return { bytes, readable };
}

/**
 * Cut bytes into runs that are all text or all dots. Runs also end at every
 * word, so that each one belongs to a single word of the table.
 */
export function splitRuns(bytes, wordBytes, readable = findReadable(bytes)) {
  const runs = [];
  for (let start = 0; start < bytes.length; ) {
    let end = start + 1;
    while (end < bytes.length && readable[end] === readable[start] && end % wordBytes) end++;
    const isText = readable[start];
    const text = isText
      ? String.fromCharCode(...bytes.slice(start, end))
      : DOT.repeat(end - start);
    runs.push({ start, end, isText, text });
    start = end;
  }
  return runs;
}
