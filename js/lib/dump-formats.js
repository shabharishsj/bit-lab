// Formats that can't be read one line at a time as "offset, then values":
// firmware files, arrays in source code, escaped strings and dumps in binary.
//
// Each reader gets the whole text and returns null if it isn't in that format.
// Otherwise it returns { rows, wrongChecksums }, with each row as
// { offset, values }, where `offset` is null if it just follows the row before.

import { byteToHex } from './bytes.js';
import { hexToBytes } from './dump-text-column.js';

const splitLines = (text) =>
  text
    .split(/\r?\n/)
    .map((line, i) => ({ text: line.trim(), number: i + 1 }))
    .filter((line) => line.text);

const toValues = (bytes) =>
  bytes.map((byte) => ({ digits: byteToHex(byte), hasPrefix: false }));

const sumOf = (bytes) => bytes.reduce((total, byte) => total + byte, 0);

const joinBytes = (bytes) => BigInt(`0x${bytes.map(byteToHex).join('')}`);

// ---------- Intel HEX ----------

// :LLAAAATT, then the data and a checksum. LL is the length, AAAA the address
// and TT the type: 0 is data, and 2 and 4 set the upper part of later addresses.
function readIntelHex(text) {
  const lines = splitLines(text);
  const isRecord = (line) => /^:([0-9a-f]{2}){5,}$/i.test(line.text);
  if (!lines.length || !lines.every(isRecord)) return null;

  const rows = [];
  const wrongChecksums = [];
  let base = 0n;

  for (const line of lines) {
    const bytes = hexToBytes(line.text.slice(1));
    const [length, high, low, type] = bytes;
    const data = bytes.slice(4, 4 + length);
    if (data.length < length || sumOf(bytes) % 256 !== 0) wrongChecksums.push(line.number);

    if (type === 0 && data.length) {
      rows.push({ offset: base + joinBytes([high, low]), values: toValues(data) });
    } else if (type === 2) base = joinBytes(data) << 4n;
    else if (type === 4) base = joinBytes(data) << 16n;
  }
  return { rows, wrongChecksums };
}

// ---------- Motorola S-records ----------

// S, a type, the length, an address, the data and a checksum. Types 1, 2 and 3
// hold data, with addresses of 2, 3 and 4 bytes.
function readSRecords(text) {
  const lines = splitLines(text);
  const isRecord = (line) => /^S\d([0-9a-f]{2}){3,}$/i.test(line.text);
  if (!lines.length || !lines.every(isRecord)) return null;

  const rows = [];
  const wrongChecksums = [];
  for (const line of lines) {
    const bytes = hexToBytes(line.text.slice(2));
    if (bytes.length !== bytes[0] + 1 || sumOf(bytes) % 256 !== 255) {
      wrongChecksums.push(line.number);
    }
    const addressBytes = { 1: 2, 2: 3, 3: 4 }[line.text[1]];
    if (!addressBytes) continue;
    const data = bytes.slice(1 + addressBytes, -1);
    if (data.length) {
      rows.push({ offset: joinBytes(bytes.slice(1, 1 + addressBytes)), values: toValues(data) });
    }
  }
  return { rows, wrongChecksums };
}

// ---------- Source code ----------

/** Arrays such as {0x48, 0x65} or [0x48, 0x65]. Plain numbers could be decimal, so they need 0x. */
function readSourceArrays(text) {
  const code = text
    .replace(/\/\*[^]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, ' ')
    .replace(/\(byte\)/gi, '');

  const values = [];
  for (const [, list] of code.matchAll(/[{[]([^{}[\]]*)[}\]]/g)) {
    const items = list.split(',').map((item) => item.trim()).filter(Boolean);
    const numbers = items.map((item) => item.match(/^0x([0-9a-f]{1,16})[ul]*$/i));
    if (numbers.length < 2 || !numbers.every(Boolean)) continue;
    for (const [, digits] of numbers) values.push({ digits, hasPrefix: true });
  }
  return values.length ? { rows: [{ offset: null, values }] } : null;
}

const ESCAPES = { n: 10, r: 13, t: 9, 0: 0, a: 7, b: 8, f: 12, v: 11 };
const ESCAPE = /\\(?:x([0-9a-f]{2})|([^]))/gi;

/** Strings such as "\x48\x65" or b'Hi\x00', where letters stand for themselves. */
function readEscapedStrings(text) {
  if (!/\\x[0-9a-f]{2}|\bb(['"]).*\1/i.test(text)) return null;
  // A dump can have \x in its text column.
  if (/^\W*(0x)?[0-9a-f]{4,16}:?\s+(0x)?[0-9a-f]{2}/im.test(text)) return null;

  const strings = Array.from(
    text.matchAll(/(["'])((?:\\.|(?!\1)[^\\\n])*)\1/g),
    ([, , contents]) => contents,
  );
  // With no quotes around it, only the escapes themselves are bytes.
  const contents = strings.length
    ? strings.join('')
    : text.match(/\\x[0-9a-f]{2}/gi).join('');

  const bytes = [];
  let end = 0;
  const addText = (part) => bytes.push(...new TextEncoder().encode(part));
  for (const match of contents.matchAll(ESCAPE)) {
    const [escape, digits, letter] = match;
    addText(contents.slice(end, match.index));
    if (digits) bytes.push(parseInt(digits, 16));
    else if (letter in ESCAPES) bytes.push(ESCAPES[letter]);
    else addText(letter);
    end = match.index + escape.length;
  }
  addText(contents.slice(end));
  return bytes.length ? { rows: [{ offset: null, values: toValues(bytes) }] } : null;
}

// ---------- Binary ----------

/**
 * xxd -b writes each byte as eight 0s and 1s. Hex words can look the same, so
 * the offsets have to go up by the number of groups on each line.
 */
function readBinaryDigits(text) {
  const rows = splitLines(text).map((line) => {
    const match = line.text.match(/^([0-9a-f]{4,16}):\s+([01]{8}(?: [01]{8})*)(?:\s{2}.*)?$/i);
    if (!match) return null;
    const bytes = match[2].split(' ').map((digits) => parseInt(digits, 2));
    return { offset: BigInt(`0x${match[1]}`), values: toValues(bytes) };
  });
  const countsBytes = rows.every(
    (row, i) =>
      row &&
      (i === 0 || row.offset === rows[i - 1].offset + BigInt(rows[i - 1].values.length)),
  );
  return rows.length > 1 && countsBytes ? { rows } : null;
}

const READERS = [
  readIntelHex,
  readSRecords,
  readBinaryDigits,
  readEscapedStrings,
  readSourceArrays,
];

/** Read the text if it's in one of these formats, or return null. */
export function readSpecialFormat(text) {
  for (const read of READERS) {
    const result = read(text);
    if (result) return { wrongChecksums: [], ...result };
  }
  return null;
}
