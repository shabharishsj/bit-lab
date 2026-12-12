// Reads hex dumps from many tools (xxd, hexdump, od, gdb, tcpdump, PowerShell,
// firmware files and more) and turns them into bytes with their offsets.
//
// parseDump works in steps, each with its own file where it's more than a few lines:
//   1. dump-formats.js reads formats that aren't "offset, then values" line by line.
//   2. dump-lines.js tidies each line of the rest into that form.
//   3. Here, each line is split into its offset and values, the offsets' base is
//      worked out, and text that was taken for values is removed.
//   4. The rows are joined into runs of bytes.
//
// Every format it knows has an example in tests/dump-examples.js.

import { byteToHex } from './bytes.js';
import { readSpecialFormat } from './dump-formats.js';
import { numbersColumns, tidyLine } from './dump-lines.js';
import {
  hexToBytes,
  isHexBytes,
  isTextOf,
  removeTextColumn,
  splitValues,
  withoutPrefix,
} from './dump-text-column.js';

export const MAX_BYTES = 1024 * 1024;

// A "*" can stand for any number of lines. More than this stays a gap, so that what
// comes after it can be found.
const MAX_REPEATED_BYTES = 8192;

// ---------- Values ----------

const VALUE_SIZES = [2, 4, 8, 16]; // in digits
const valueDigits = (digits) => VALUE_SIZES.find((size) => size >= digits.length) ?? 8;

/** "77-6f" or "77:6f" inside a row of bytes becomes "77 6f". Text after the row is left alone. */
const separatePairs = (text) =>
  text.replace(/^(?:[0-9a-f]{2}[ :-]{1,2}){1,15}[0-9a-f]{2}(?![0-9a-f])/i, (row) =>
    row.replace(/[:-]/g, ' '),
  );

/** Read values up to the first thing that isn't whole hex bytes. */
function readValues(text) {
  const values = [];
  for (const item of splitValues(removeTextColumn(separatePairs(text)))) {
    const match = item.match(/^(0x)?([0-9a-f]+)$/i);
    const isEven = match?.[2].length % 2 === 0;
    // A 0x value may have lost its leading zeros. A very long one is just a string of bytes.
    const hasPrefix = Boolean(match?.[1]) && match[2].length <= 16;
    if (!match || (!hasPrefix && !isEven)) return { values, stoppedEarly: true };
    values.push({ digits: match[2], hasPrefix });
  }
  return { values, stoppedEarly: false };
}

/** The most digits in any value. A loop, because a long dump has too many for Math.max(...). */
const widestValue = (values) =>
  values.reduce((widest, { digits }) => Math.max(widest, valueDigits(digits)), 0);

const countBytes = (values) =>
  values.reduce((total, { digits }) => total + Math.ceil(digits.length / 2), 0);

// ---------- Finding the offset on a line ----------

const OFFSET_COLUMN = /^([0-9a-f]{4,16})\s+(.*)$/i;

// An offset with no colon, told apart by its length and the bytes after it.
const BARE_OFFSETS = [
  /^[0-9a-f]{6,8}\s+[0-9a-f]{2}([0-9a-f]{2})?(\s|$)/i, // od, hexdump: 0000010 48 65
  /^[0-9a-f]{4}(\s{2,}[0-9a-f]{2}|\s+[0-9a-f]{2}\s+[0-9a-f]{2})(\s|$)/i, // Wireshark: 0010  48 65
  /^[0-9a-f]{9,16}(\s+[0-9a-f]{2}){4}(\s|$)/i, // PowerShell 7: 0000000000000010 48 65 6c 6c
  /^([0-9a-f]{2}){2,7}[0-9a-f]\s+[0-9a-f]{4}/i, // an odd number of digits can't be bytes
];

// "0010: 48 65", perhaps with a time or a name in front.
const OFFSET_WITH_COLON =
  /^(?:.*?[\s:])??((?:0x)?[0-9a-f]+):\s+(?=(?:0x)?[0-9a-f]+(?:[\s,]|[:-][0-9a-f]|$))(.*)$/i;
const OFFSET_THEN_ANYTHING = /^((?:0x)?[0-9a-f]+):(.*)$/i;

const SPACES = [0x20, 0x40]; // in ASCII and EBCDIC
const areSpaces = (bytes) => bytes.every((byte) => SPACES.includes(byte));

/**
 * Is `text` exactly these values as characters, one for every byte? Spaces at
 * either end may be missing, since they look the same as the gap around it.
 */
function isWholeTextOf(text, values) {
  const bytes = values.flatMap((value) => hexToBytes(withoutPrefix(value)));
  const missing = bytes.length - text.length;
  if (missing < 0) return false;
  for (let before = 0; before <= missing; before++) {
    const shown = ' '.repeat(before) + text;
    const couldBeSpaces = areSpaces(bytes.slice(0, before)) && areSpaces(bytes.slice(shown.length));
    if (couldBeSpaces && isTextOf(shown, values)) return true;
  }
  return false;
}

/** When the text column matches every value but the first, the first is an offset. */
function startsWithOffset(line) {
  if (!/^[0-9a-f]{4,16}\s/i.test(line)) return false;

  // There can be wide gaps between the values too, so try each one.
  for (const gap of line.matchAll(/\s{2,}|\s(?=[|*>])/g)) {
    const values = splitValues(line.slice(0, gap.index));
    if (!values.every(isHexBytes)) return false;

    const text = line.slice(gap.index + gap[0].length);
    const withoutFrame = text.replace(/^([|*>])(.*)[|*<]$/, '$2');
    const matches = (some) => isWholeTextOf(text, some) || isWholeTextOf(withoutFrame, some);
    if (values.length > 1 && matches(values.slice(1)) && !matches(values)) return true;
  }
  return false;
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

/**
 * Values after a log's prefix, as in "[ 12.5] rx: 48 65". It takes at least two,
 * so that a line such as "size: 1000" isn't read as data.
 */
function skipLogPrefix(text) {
  for (const { index, 0: mark } of text.matchAll(/[\]:=>)]\s+/g)) {
    const rest = text.slice(index + mark.length);
    const { values, stoppedEarly } = readValues(rest);
    if (values.length >= 2 && !stoppedEarly) return rest;
  }
  return text;
}

// ---------- Offsets in other bases ----------

const BASES = [
  { base: 16, digits: /^[0-9a-f]+$/i, prefix: '0x' },
  { base: 10, digits: /^[0-9]+$/, prefix: '' },
  { base: 8, digits: /^[0-7]+$/, prefix: '0o' },
];

const toOffset = (digits, { prefix }) => BigInt(prefix + digits);

/**
 * Do the offsets go up by the number of bytes on each line? A line can seem to
 * hold more than that if its text looks like hex, and after a "*" any number of
 * whole lines may be missing.
 */
function countsBytes(rows, base) {
  return rows.every((row, i) => {
    if (!base.digits.test(row.offset)) return false;
    if (i === 0) return true;
    const previous = rows[i - 1];
    const step = toOffset(row.offset, base) - toOffset(previous.offset, base);
    const byteCount = BigInt(countBytes(previous.values));
    if (row.followsRepeat) return step > 0n && byteCount > 0n && step % byteCount === 0n;
    return step > 0n && step <= byteCount && holdsWholeValues(previous.values, step);
  });
}

/** Whether some of the values, from the first, add up to exactly `byteCount` bytes. */
function holdsWholeValues(values, byteCount) {
  return valuesWithin(values, byteCount) !== null;
}

function valuesWithin(values, byteCount) {
  let count = 0n;
  for (const [i, { digits }] of values.entries()) {
    count += BigInt(Math.ceil(digits.length / 2));
    if (count === byteCount) return values.slice(0, i + 1);
  }
  return null;
}

/** Offsets are nearly always hex, but od counts in octal, or in decimal if asked. */
function findBase(rows) {
  const withOffsets = rows.filter((row) => row.offset !== null);
  if (withOffsets.length < 2) return BASES[0];
  return BASES.find((base) => countsBytes(withOffsets, base)) ?? BASES[0];
}

// ---------- Reading the lines ----------

/** The lines worth reading, each { text, number, followsRepeat }. */
function readLines(text) {
  const lines = [];
  let followsRepeat = false;
  for (const [i, line] of text.split(/\r?\n/).entries()) {
    const tidied = tidyLine(line);
    if (tidied === '*') followsRepeat = true; // lines the same as the last one were left out
    else if (tidied) {
      lines.push({ text: tidied, number: i + 1, followsRepeat });
      followsRepeat = false;
    }
  }
  return lines;
}

/** Lines whose first column counts up by the bytes after it, so it must be an offset. */
function findCountingColumn(lines) {
  const rows = lines
    .map((line) => {
      const match = line.text.match(OFFSET_COLUMN);
      const values = match ? readValues(match[2]).values : [];
      return values.length ? { ...line, offset: match[1], values } : null;
    })
    .filter(Boolean);
  const isCounting = rows.length > 1 && BASES.some((base) => countsBytes(rows, base));
  return new Set(isCounting ? rows.map((row) => row.number) : []);
}

/** Split a line into { offset, body }, where `offset` is null if it has none. */
function splitOffset(text, isInCountingColumn) {
  const isOffsetColumn =
    isInCountingColumn ||
    startsWithOffset(text) ||
    BARE_OFFSETS.some((pattern) => pattern.test(text));
  if (isOffsetColumn) {
    const match = text.match(OFFSET_COLUMN);
    return { offset: match[1], body: match[2] };
  }
  const match = text.match(OFFSET_WITH_COLON) ?? text.match(OFFSET_THEN_ANYTHING);
  if (match) return { offset: withoutPrefix(match[1]), body: match[2] };
  return { offset: null, body: text };
}

/** hexdump and od end with a line that holds only the offset after the last byte. */
function isClosingOffset(text, rows) {
  if (!/^[0-9a-f]{6,16}$/i.test(text) || !rows.length || rows[0].offset === null) return false;
  if (text.length % 2 === 1) return true;
  if (widestValue(rows.flatMap((row) => row.values)) < 8 && text.length <= 8) return true;

  const last = rows.at(-1);
  return BASES.some(
    (base) =>
      base.digits.test(text) &&
      base.digits.test(last.offset) &&
      toOffset(text, base) === toOffset(last.offset, base) + BigInt(countBytes(last.values)),
  );
}

/**
 * Text on the right is usually removed by comparing it with the bytes. When it
 * can't be told apart that way, the offsets say how many bytes a line really has.
 */
function trimToOffsets(rows, closing, base) {
  const steps = rows.map((row, i) => {
    const next = rows[i + 1] ?? closing;
    if (!next || next.followsRepeat || row.offset === null || next.offset === null) return null;
    return toOffset(next.offset, base) - toOffset(row.offset, base);
  });
  const fullLine = steps.find((step) => step !== null && step > 0n) ?? null;

  return rows.map((row, i) => {
    const isLast = i === rows.length - 1;
    const byteCount = steps[i] ?? (isLast ? fullLine : null);
    if (byteCount === null || byteCount <= 0n) return row;

    const values = valuesWithin(row.values, byteCount);
    if (!values) return row;
    const extra = row.values.slice(values.length).map(({ digits }) => digits);
    const isText =
      row.stoppedEarly ||
      isTextOf(
        extra.join(' '),
        values.map(({ digits }) => digits),
      );
    if (extra.length && !isText) return row;
    return { ...row, values, stoppedEarly: false };
  });
}

/** Every row of an ordinary dump, with what couldn't be read. */
function readRows(text) {
  const lines = readLines(text);
  const pairs = readAddressPairs(lines);
  const counting = findCountingColumn(lines);

  let rows = [];
  let closing = null;
  const headings = [];
  const skippedLines = [];

  for (const [i, line] of lines.entries()) {
    if (isClosingOffset(line.text, rows)) {
      closing = { offset: line.text, values: [], followsRepeat: line.followsRepeat };
      continue;
    }
    const split = pairs
      ? { offset: withoutPrefix(pairs[i][1]), body: pairs[i][2] }
      : splitOffset(line.text, counting.has(line.number));

    let result = readValues(split.body);
    if (!result.values.length && split.offset === null) {
      result = readValues(skipLogPrefix(split.body));
    }
    if (split.offset === null && numbersColumns(line.text)) {
      headings.push(line.number);
    }
    if (result.values.length) rows.push({ ...line, offset: split.offset, ...result });
    else skippedLines.push(line.number);
  }

  // A line that numbers the columns is only a heading if the others have offsets.
  const hasOffsets = rows.some((row) => row.offset !== null);
  if (hasOffsets) rows = rows.filter((row) => !headings.includes(row.number));

  const base = findBase(closing ? [...rows, closing] : rows);
  rows = trimToOffsets(rows, closing, base);

  return {
    rows: rows.map((row) => ({
      ...row,
      offset: row.offset === null ? null : toOffset(row.offset, base),
    })),
    offsetBase: base.base,
    smallestValue: pairs ? 8 : 0,
    skippedLines: skippedLines.filter((number) => !headings.includes(number)),
    partialLines: rows.filter((row) => row.stoppedEarly).map((row) => row.number),
  };
}

// ---------- Joining the rows ----------

/** Join rows that follow on from each other, and stop after MAX_BYTES. */
function joinRows(rows, prefixedDigits) {
  const segments = [];
  let byteCount = 0;
  let repeatedBytes = 0;
  let previousRow = [];

  for (const [i, row] of rows.entries()) {
    // 0x values may have lost leading zeros. Plain digits are exactly the bytes shown.
    const bytes = row.values.flatMap(({ digits, hasPrefix }) =>
      hexToBytes(hasPrefix ? digits.padStart(prefixedDigits, '0') : digits),
    );
    const previous = segments.at(-1);
    const endOfPrevious = previous && previous.offset + BigInt(previous.bytes.length);

    // Put back the lines a "*" stands for.
    if (row.followsRepeat && previous && row.offset !== null) {
      const missing = Number(row.offset - endOfPrevious);
      const isWhole = missing > 0 && missing % previousRow.length === 0;
      if (isWhole && missing <= MAX_REPEATED_BYTES) {
        for (let added = 0; added < missing; added += previousRow.length) {
          previous.bytes.push(...previousRow);
        }
        byteCount += missing;
        repeatedBytes += missing;
      }
    }

    const followsOn =
      previous &&
      (row.offset === null || row.offset === previous.offset + BigInt(previous.bytes.length));
    if (followsOn) for (const byte of bytes) previous.bytes.push(byte);
    else segments.push({ offset: row.offset ?? 0n, bytes });
    previousRow = bytes;

    byteCount += bytes.length;
    if (byteCount >= MAX_BYTES) {
      return { segments, byteCount, repeatedBytes, truncated: i < rows.length - 1 };
    }
  }
  return { segments, byteCount, repeatedBytes, truncated: false };
}

/**
 * Read a dump. The result has:
 *   segments        runs of bytes, each { offset, bytes }
 *   byteCount       how many bytes were read
 *   valueBits       the width of the values as they were written
 *   hasOffsets      whether any line had an offset
 *   offsetBase      16, or 10 or 8 if the offsets count in decimal or octal
 *   repeatedBytes   how many bytes a "*" in the dump stood for
 *   truncated       whether the dump was longer than MAX_BYTES
 *   skippedLines    numbers of the lines with nothing to read
 *   partialLines    numbers of the lines that were only read in part
 *   wrongChecksums  numbers of the lines in a firmware file with a wrong checksum
 */
export function parseDump(text) {
  const { rows, smallestValue = 0, ...details } = readSpecialFormat(text) ?? readRows(text);

  const values = rows.flatMap((row) => row.values);
  const prefixed = values.filter(({ hasPrefix }) => hasPrefix);
  const prefixedDigits = Math.max(smallestValue, widestValue(prefixed));

  return {
    ...joinRows(rows, prefixedDigits),
    valueBits: Math.max(prefixedDigits, widestValue(values)) * 4,
    hasOffsets: rows.some((row) => row.offset !== null),
    offsetBase: 16,
    skippedLines: [],
    partialLines: [],
    wrongChecksums: [],
    ...details,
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
  const swapped = bytes.slice();
  if (!groupSize) return swapped;
  for (let end = groupSize; end <= bytes.length; end += groupSize) {
    for (let i = 0; i < groupSize; i++) swapped[end - 1 - i] = bytes[end - groupSize + i];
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
