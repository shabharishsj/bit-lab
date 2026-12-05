// Reading, sizing and slicing whole numbers. Everything is a BigInt, so values
// up to 128 bits stay exact.

export const WIDTHS = [8, 16, 32, 64, 128];
export const TOOL_WIDTHS = [8, 16, 32, 64]; // for calculating, as in C
export const BASE_NAMES = { 16: 'hex', 10: 'decimal', 8: 'octal', 2: 'binary' };

const BASE_PREFIXES = { 16: '0x', 10: '', 8: '0o', 2: '0b' };
const VALID_DIGITS = {
  16: /^[0-9a-f]+$/i,
  10: /^[0-9]+$/,
  8: /^[0-7]+$/,
  2: /^[01]+$/,
};

/** The largest unsigned value of this width, which is also a mask of all its bits. */
export const maxValue = (width) => (1n << BigInt(width)) - 1n;

/** The lowest signed value of this width. */
export const minSigned = (width) => -(1n << BigInt(width - 1));

export const toSigned = (value, width) => BigInt.asIntN(width, value);

export const toUnsigned = (value, width) => BigInt.asUintN(width, value);

/** Bits `high` down to `low`, moved down to start at bit 0. */
export const extractBits = (value, high, low) =>
  (value >> BigInt(low)) & maxValue(high - low + 1);

export const countOnes = (value) => value.toString(2).replace(/0/g, '').length;

/** '10110' becomes '1 0110': groups of four, counted from the right. */
export const groupDigits = (digits) => digits.replace(/\B(?=(.{4})+$)/g, ' ');

/** All bits of a value, padded to its width and grouped in fours. */
export const toBinaryGroups = (value, width) =>
  groupDigits(value.toString(2).padStart(width, '0'));

export function swapBytes(value, width) {
  let swapped = 0n;
  for (let i = 0; i < width; i += 8) {
    swapped = (swapped << 8n) | (value & 0xffn);
    value >>= 8n;
  }
  return swapped;
}

/** The bytes of a value, most significant first. */
export function toBytes(value, width) {
  const bytes = [];
  for (let shift = width - 8; shift >= 0; shift -= 8) {
    bytes.push(Number((value >> BigInt(shift)) & 0xffn));
  }
  return bytes;
}

/**
 * Read text as a number in `base`, unless a prefix such as 0x says otherwise.
 * Returns { value, base }, { incomplete: true } when there are no digits yet,
 * or { error }.
 */
export function parseNumber(text, base) {
  let digits = text.replace(/[\s_,]/g, '');
  let negative = false;

  if (/^[+-]/.test(digits)) {
    negative = digits[0] === '-';
    digits = digits.slice(1);
  }
  if (/^0x/i.test(digits)) {
    base = 16;
    digits = digits.slice(2);
  } else if (base !== 16 && /^0b/i.test(digits)) {
    // In hex, 0b1 is a perfectly good number.
    base = 2;
    digits = digits.slice(2);
  } else if (/^0o/i.test(digits)) {
    base = 8;
    digits = digits.slice(2);
  }

  digits = digits.replace(/[ul]+$/i, ''); // C suffixes, as in 0xFFul
  if (!digits) return { incomplete: true };
  if (!VALID_DIGITS[base].test(digits)) {
    return { error: `That isn't a valid ${BASE_NAMES[base]} number.` };
  }

  const value = BigInt(BASE_PREFIXES[base] + digits);
  return { value: negative ? -value : value, base };
}

/**
 * Read a number whose base isn't known. Digits alone are decimal, but pairs
 * such as "12 34 56" are bytes, and anything else is tried as hex.
 */
export function parseAnyNumber(text) {
  const looksDecimal = /^\s*[+-]?(0[xbo]|[\d\s_,]+[ul]*$)/i.test(text);
  const looksLikeBytes = /^\s*[0-9a-f]{2}(\s+[0-9a-f]{2})+\s*$/i.test(text);
  return parseNumber(text, looksDecimal && !looksLikeBytes ? 10 : 16);
}

/** Read a number that has to fit in `width` bits. Returns { value } or { error }. */
export function parseToWidth(text, width) {
  const parsed = parseAnyNumber(text);
  if (parsed.incomplete) return { error: 'Enter a number, such as 0xff0.' };
  if (parsed.error) return parsed;
  if (parsed.value > maxValue(width) || parsed.value < minSigned(width)) {
    return { error: `That number needs more than ${width} bits.` };
  }
  return { value: toUnsigned(parsed.value, width) };
}

/** The smallest width from `widths`, at least `minimum`, that holds an unsigned value. */
export const widthFor = (value, minimum, widths = WIDTHS) =>
  widths.find((width) => width >= minimum && value <= maxValue(width));

/**
 * Pick the width and sign to show a typed number with. `minimum` is the width
 * the person chose: the number grows past it only when it has to.
 * Returns null when 128 bits isn't enough.
 */
export function fitNumber(number, { base, signed, minimum }) {
  const readAsSigned = signed || number < 0n;
  const fits = (width) => {
    if (number < 0n) return number >= minSigned(width);
    if (readAsSigned && base === 10) return number <= maxValue(width - 1);
    return number <= maxValue(width);
  };
  const result = (width, isSigned) => ({
    value: toUnsigned(number, width),
    width,
    signed: isSigned,
  });

  const width = WIDTHS.find((candidate) => candidate >= minimum && fits(candidate));

  // Rather than jump to 128 bits only to make room for a sign, go unsigned.
  if (width === 128 && minimum < 128 && number >= 0n && number <= maxValue(64)) {
    return result(64, false);
  }
  if (width) return result(width, readAsSigned);
  if (number >= 0n && number <= maxValue(128)) return result(128, false);
  return null;
}
