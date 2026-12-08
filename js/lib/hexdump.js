// Reads hex dumps from many tools (xxd, hexdump, od, gdb, tcpdump, mainframe
// consoles and more) and turns them into bytes with their offsets.

import { byteToHex } from './bytes.js';

export const MAX_BYTES = 8192;

const isHexBytes = (text) => /^(0x)?([0-9a-f]{2})+$/i.test(text);
const withoutPrefix = (text) => text.replace(/^0x/i, '');
const hexToBytes = (digits) => digits.match(/../g).map((pair) => parseInt(pair, 16));
const splitValues = (text) => text.split(/[\s,]+/).filter(Boolean);

// ---------- Text columns ----------
//
// Most dumps repeat their bytes as text on the right. That text has to go, but
// it can look like hex itself ("added" or "face"), so it's only removed when it
// matches the bytes before it.

// Letters and digits in EBCDIC, the encoding in mainframe dumps. It's only used
// to spot their text column.
const EBCDIC = new Map();
for (const [start, characters] of [
  [0x81, 'abcdefghi'],
  [0x91, 'jklmnopqr'],
  [0xa2, 'stuvwxyz'],
  [0xc1, 'ABCDEFGHI'],
  [0xd1, 'JKLMNOPQR'],
  [0xe2, 'STUVWXYZ'],
  [0xf0, '0123456789'],
]) {
  [...characters].forEach((character, i) => EBCDIC.set(start + i, character));
}

const isLetterOrDigit = (character = '') => /[0-9a-z]/i.test(character);

/** Is `text` how these values look as characters? Their bytes may be in either order. */
function isTextOf(text, values) {
  const groups = values.map((value) => hexToBytes(withoutPrefix(value)));
  const inOrder = groups.flat();
  const reversed = groups.flatMap((group) => group.slice().reverse());

  // Bytes that can't be shown may be any filler, but never a letter or digit.
  const matchesAscii = (byte, i) =>
    byte > 32 && byte < 127
      ? text[i] === String.fromCharCode(byte)
      : !isLetterOrDigit(text[i]);
  const matchesEbcdic = (byte, i) =>
    EBCDIC.has(byte) ? text[i] === EBCDIC.get(byte) : !isLetterOrDigit(text[i]);

  return [inOrder, reversed].some(
    (bytes) =>
      text.length <= bytes.length &&
      (bytes.every(matchesAscii) || bytes.every(matchesEbcdic)),
  );
}

function removeTextColumn(line) {
  for (const gap of line.matchAll(/\s{2,}/g)) {
    const values = splitValues(line.slice(0, gap.index));
    if (!values.every(isHexBytes)) break;
    if (!values.length) continue;

    // The text can begin with spaces of its own, so try every start in the gap.
    const gapEnd = gap.index + gap[0].length;
    for (let start = gap.index + 1; start <= gapEnd; start++) {
      if (isTextOf(line.slice(start), values)) return line.slice(0, gap.index);
    }
  }
  return line.replace(/\s+(\|.{0,40}\||>.{0,40}<|\*.{0,40}\*)$/, '');
}

// ---------- Offsets ----------

const OFFSET_COLUMN = /^([0-9a-f]{4,16})\s+(.*)$/i;

// An offset with no colon, told apart by its length and the bytes after it:
// 6 to 8 digits and then one or two bytes, as in od and hexdump,
// or 4 digits and then a wide gap or two bytes, as in xxd -c and tcpdump.
const BARE_OFFSET = new RegExp(
  '^(' +
    '[0-9a-f]{6,8}\\s+[0-9a-f]{2}([0-9a-f]{2})?' +
    '|[0-9a-f]{4}(\\s{2,}[0-9a-f]{2}|\\s+[0-9a-f]{2}\\s+[0-9a-f]{2})' +
    ')(\\s|$)',
  'i',
);

// "0010: 48 65", perhaps with a time or a name in front.
const OFFSET_WITH_COLON =
  /^(?:.*?[\s:])??((?:0x)?[0-9a-f]+):\s+(?=(?:0x)?[0-9a-f]+(?:[\s,]|$))(.*)$/i;
const OFFSET_THEN_ANYTHING = /^((?:0x)?[0-9a-f]+):(.*)$/i;

/** Rewrite less common ways to write an offset as "offset: ". */
const normalizeOffset = (line) =>
  line
    .replace(/^(0x[0-9a-f]+)\s*<[^>]*>:/i, '$1:') // gdb: 0x7ffe <buffer+16>:
    .replace(/^\+([0-9a-f]{1,16})\s+/i, '$1: ') // +0010
    .replace(/^([0-9a-f]{1,8})_([0-9a-f]{8})\.?\s+/i, '$1$2: ') // 00000001_0000a000
    .replace(/^([0-9a-f]{4,16})\.\s+/i, '$1: '); // 0000a000.

/** When the text column matches every value but the first, the first is an offset. */
function startsWithOffset(line) {
  const match = line.match(/^([0-9a-f]{4,16}\s.*?)\s+[|*>](.{1,40})[|*<]$/i);
  if (!match) return false;

  const values = match[1].split(/\s+/);
  if (values.length < 2 || !values.every(isHexBytes)) return false;

  const data = values.slice(1);
  const byteCount = data.join('').length / 2;
  return [match[2], match[2].slice(1, -1)].some(
    (text) => text.length === byteCount && isTextOf(text, data),
  );
}

/** Lines of "0x1000 0x12345678", where the address goes up by 4 each time. */
function readAddressPairs(lines) {
  const pairs = lines.map(({ text }) =>
    text.match(/^(0x[0-9a-f]+)[\s:]+(0x[0-9a-f]{1,8})$/i),
  );
  const countsUp = pairs.every(
    (pair, i) => pair && (i === 0 || BigInt(pair[1]) === BigInt(pairs[i - 1][1]) + 4n),
  );
  return lines.length > 1 && countsUp ? pairs : null;
}

/** Each line as "offset, then bytes", or null where a line doesn't fit that. */
function readOffsetColumn(lines) {
  return lines.map(({ text }) => {
    const match = text.match(OFFSET_COLUMN);
    if (!match) return null;
    const values = removeTextColumn(match[2]).split(/\s+/);
    if (!values.every(isHexBytes)) return null;
    const digits = values.join('').replace(/0x/gi, '');
    return { offset: BigInt(`0x${match[1]}`), byteCount: BigInt(digits.length / 2) };
  });
}

// ---------- Dumps ----------

const valueDigits = (digits) => [2, 4, 8, 16].find((size) => size >= digits.length) ?? 8;

/** Read values up to the first thing that isn't whole hex bytes. */
function readValues(text) {
  const values = [];
  for (const item of splitValues(removeTextColumn(text))) {
    const match = item.match(/^(0x)?([0-9a-f]+)$/i);
    const hasPrefix = Boolean(match?.[1]);
    const isWhole = match && (hasPrefix ? match[2].length <= 16 : match[2].length % 2 === 0);
    if (!isWhole) return { values, stoppedEarly: true };
    values.push({ digits: match[2], hasPrefix });
  }
  return { values, stoppedEarly: false };
}

/** Join rows that follow on from each other, and stop after MAX_BYTES. */
function joinRows(rows, prefixedDigits) {
  const segments = [];
  let byteCount = 0;

  for (const [i, row] of rows.entries()) {
    // 0x values may have lost leading zeros. Plain digits are exactly the bytes shown.
    const bytes = row.values.flatMap(({ digits, hasPrefix }) =>
      hexToBytes(hasPrefix ? digits.padStart(prefixedDigits, '0') : digits),
    );
    const previous = segments.at(-1);
    const followsOn =
      previous &&
      (row.offset === null ||
        row.offset === previous.offset + BigInt(previous.bytes.length));

    if (followsOn) previous.bytes.push(...bytes);
    else segments.push({ offset: row.offset ?? 0n, bytes });

    byteCount += bytes.length;
    if (byteCount >= MAX_BYTES) {
      return { segments, byteCount, truncated: i < rows.length - 1 };
    }
  }
  return { segments, byteCount, truncated: false };
}

/**
 * Read a dump. The result has:
 *   segments      runs of bytes, each { offset, bytes }
 *   byteCount     how many bytes were read
 *   valueBits     the width of the values as they were written
 *   hasOffsets    whether any line had an offset
 *   truncated     whether the dump was longer than MAX_BYTES
 *   skippedLines  numbers of the lines with nothing to read
 *   partialLines  numbers of the lines that were only read in part
 */
export function parseDump(text) {
  const lines = text
    .split(/\r?\n/)
    .map((line, i) => ({ text: normalizeOffset(line.trim()), number: i + 1 }))
    .filter((line) => line.text && line.text !== '*');

  const pairs = readAddressPairs(lines);

  // A first column that goes up by the bytes on each line is an offset, however long it is.
  const column = readOffsetColumn(lines);
  const columnRows = column.filter(Boolean);
  const lastRow = columnRows.at(-1);
  const endOffset = lastRow ? lastRow.offset + lastRow.byteCount : null;
  const columnCountsUp =
    columnRows.length > 1 &&
    columnRows.every((row, i) => {
      const previous = columnRows[i - 1];
      return !previous || row.offset === previous.offset + previous.byteCount;
    });

  const rows = [];
  const skippedLines = [];
  const partialLines = [];
  let valueBits = 0;
  let prefixedDigits = pairs ? 8 : 0;

  for (const [i, line] of lines.entries()) {
    let offset = null;
    let body = line.text;

    const isOffsetColumn =
      (columnCountsUp && column[i]) || startsWithOffset(body) || BARE_OFFSET.test(body);
    // hexdump and od end with a line that holds only the final offset.
    const isClosingOffset =
      /^[0-9a-f]{6,8}$/i.test(body) &&
      rows.length > 0 &&
      rows[0].offset !== null &&
      (valueBits < 32 || BigInt(`0x${body}`) === endOffset);

    if (pairs) {
      offset = BigInt(pairs[i][1]);
      body = pairs[i][2];
    } else if (isOffsetColumn) {
      const match = body.match(OFFSET_COLUMN);
      offset = BigInt(`0x${match[1]}`);
      body = match[2];
    } else if (isClosingOffset) {
      continue;
    } else {
      const match = body.match(OFFSET_WITH_COLON) ?? body.match(OFFSET_THEN_ANYTHING);
      if (match) {
        offset = BigInt(`0x${withoutPrefix(match[1])}`);
        body = match[2];
      }
    }

    const { values, stoppedEarly } = readValues(body);
    for (const { digits, hasPrefix } of values) {
      const size = valueDigits(digits);
      valueBits = Math.max(valueBits, size * 4);
      if (hasPrefix) prefixedDigits = Math.max(prefixedDigits, size);
    }

    if (!values.length) {
      skippedLines.push(line.number);
      continue;
    }
    rows.push({ offset, values });
    if (stoppedEarly) partialLines.push(line.number);
  }

  return {
    ...joinRows(rows, prefixedDigits),
    valueBits: Math.max(valueBits, prefixedDigits * 4),
    hasOffsets: rows.some((row) => row.offset !== null),
    skippedLines,
    partialLines,
  };
}

/**
 * Read plain hex, where every value is data and anything between values only
 * separates them. The result is like parseDump's, plus:
 *   ignored       pieces that aren't hex
 *   paddedCount   how many values had an odd digit and were given a leading 0
 */
export function parsePlainHex(text) {
  const bytes = [];
  const ignored = [];
  let valueBits = 0;
  let paddedCount = 0;
  let truncated = false;

  for (const item of text.split(/[\s,;]+/).filter(Boolean)) {
    if (bytes.length >= MAX_BYTES) {
      truncated = true;
      break;
    }
    const isSeparatedPairs = /^[0-9a-f]{2}([:-][0-9a-f]{2})+$/i.test(item);
    const digits = withoutPrefix(isSeparatedPairs ? item.replace(/[:-]/g, '') : item);

    if (!/^[0-9a-f]+$/i.test(digits)) {
      ignored.push(item.length > 12 ? `${item.slice(0, 12)}…` : item);
      continue;
    }

    const isOdd = digits.length % 2 === 1;
    if (isOdd) paddedCount++;
    const itemBytes = hexToBytes(isOdd ? `0${digits}` : digits);
    const valueBytes = [1, 2, 4, 8].find((size) => size >= itemBytes.length) ?? 8;
    valueBits = Math.max(valueBits, valueBytes * 8);
    for (const byte of itemBytes) bytes.push(byte); // push(...) fails on very long input
  }

  return {
    segments: bytes.length ? [{ offset: 0n, bytes }] : [],
    byteCount: bytes.length,
    valueBits,
    hasOffsets: false,
    truncated,
    skippedLines: [],
    partialLines: [],
    ignored,
    paddedCount,
  };
}

// ---------- Rearranging and writing ----------

/** Reverse the bytes in every whole group of `groupSize`. A shorter last group stays as it is. */
export function swapGroups(bytes, groupSize) {
  if (!groupSize) return bytes.slice();
  const swapped = [];
  for (let i = 0; i < bytes.length; i += groupSize) {
    const group = bytes.slice(i, i + groupSize);
    swapped.push(...(group.length === groupSize ? group.reverse() : group));
  }
  return swapped;
}

const BYTES_PER_ROW = 16;

const formatRow = (bytes, valueBytes) => {
  const values = [];
  for (let i = 0; i < bytes.length; i += valueBytes) {
    const value = bytes.slice(i, i + valueBytes);
    values.push(value.map(byteToHex).join(''));
  }
  return values.join(' ');
};

const splitRows = ({ offset, bytes }) =>
  Array.from({ length: Math.ceil(bytes.length / BYTES_PER_ROW) }, (_, i) => ({
    offset: offset + BigInt(i * BYTES_PER_ROW),
    bytes: bytes.slice(i * BYTES_PER_ROW, (i + 1) * BYTES_PER_ROW),
  }));

/** Write bytes as plain hex, on one line or with 16 bytes on each. */
export function formatPlainHex(segments, { valueBytes, multiline }) {
  if (!multiline) return formatRow(segments.flatMap(({ bytes }) => bytes), valueBytes);
  return segments
    .flatMap(splitRows)
    .map((row) => formatRow(row.bytes, valueBytes))
    .join('\n');
}

/** Write bytes as a dump. Offsets may be left out only if it would still read back the same. */
export function formatDump(segments, { valueBytes, withOffsets }) {
  if (!withOffsets && segments.length === 1) {
    const text = formatPlainHex(segments, { valueBytes, multiline: true });
    const readBack = parseDump(text).segments;
    const isSame =
      readBack.length === 1 &&
      readBack[0].offset === 0n &&
      readBack[0].bytes.join() === segments[0].bytes.join();
    if (isSame) return text;
  }

  const last = segments.at(-1);
  const end = last ? last.offset + BigInt(last.bytes.length) : 0n;
  let offsetDigits = 4;
  if (end > 0xffffn) offsetDigits = 8;
  if (end > 0xffffffffn) offsetDigits = 16;

  return segments
    .flatMap(splitRows)
    .map(({ offset, bytes }) => {
      const label = offset.toString(16).padStart(offsetDigits, '0');
      return `${label}: ${formatRow(bytes, valueBytes)}`;
    })
    .join('\n');
}
