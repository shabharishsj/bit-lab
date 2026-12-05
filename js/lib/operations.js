// Single operations on one or two numbers, and masks built from bit ranges.

import { maxValue, toSigned, toUnsigned } from './numbers.js';

const MASK_BITS = 64;

function rotateLeft(value, amount, width) {
  const bits = BigInt(width);
  const places = amount % bits;
  return ((value << places) | (value >> (bits - places))) & maxValue(width);
}

/**
 * `takes` says what an operation needs besides its first number: a second
 * 'number', 'nothing', or an amount, which is a number of places to 'shift' or
 * 'rotate', or the position of one 'bit'.
 */
export const OPERATIONS = {
  and: {
    takes: 'number',
    about: 'Keeps only the bits that are 1 in both numbers.',
    apply: (a, b) => a & b,
  },
  or: {
    takes: 'number',
    about: 'Turns on every bit that is 1 in either number.',
    apply: (a, b) => a | b,
  },
  xor: {
    takes: 'number',
    about: 'Flips the bits that are 1 in the second number.',
    apply: (a, b) => a ^ b,
  },
  not: {
    takes: 'nothing',
    about: 'Flips every bit.',
    apply: (a, _, width) => a ^ maxValue(width),
  },
  shl: {
    takes: 'shift',
    about: 'Moves every bit left and fills the right side with 0.',
    apply: (a, places, width) => (a << places) & maxValue(width),
  },
  shr: {
    takes: 'shift',
    about: 'Moves every bit right and fills the left side with 0.',
    apply: (a, places) => a >> places,
  },
  sar: {
    takes: 'shift',
    about: 'Moves every bit right and fills the left side with copies of the top bit.',
    apply: (a, places, width) => toUnsigned(toSigned(a, width) >> places, width),
  },
  rol: {
    takes: 'rotate',
    about: 'Moves every bit left. Bits that fall off the left come back on the right.',
    apply: rotateLeft,
  },
  ror: {
    takes: 'rotate',
    about: 'Moves every bit right. Bits that fall off the right come back on the left.',
    apply: (a, places, width) => {
      const bits = BigInt(width);
      return rotateLeft(a, bits - (places % bits), width);
    },
  },
  set: {
    takes: 'bit',
    about: 'Makes one bit 1. Bit 0 is on the right.',
    apply: (a, bit) => a | (1n << bit),
  },
  clear: {
    takes: 'bit',
    about: 'Makes one bit 0. Bit 0 is on the right.',
    apply: (a, bit, width) => a & (maxValue(width) ^ (1n << bit)),
  },
  flip: {
    takes: 'bit',
    about: 'Changes one bit from 0 to 1, or from 1 to 0. Bit 0 is on the right.',
    apply: (a, bit) => a ^ (1n << bit),
  },
};

/** The largest amount an operation accepts, or null if it doesn't take one. */
export function largestAmount(name, width) {
  switch (OPERATIONS[name].takes) {
    case 'shift':
    case 'rotate':
      return width;
    case 'bit':
      return width - 1;
    default:
      return null;
  }
}

/** Turn ranges such as "15:12, 3" into a mask. Returns null if they can't be read. */
export function parseMask(text) {
  let mask = 0n;
  for (const range of text.split(',')) {
    const match = range.trim().match(/^\[?\s*(\d+)\s*(?:[:-]\s*(\d+)\s*)?\]?$/);
    if (!match) return null;

    const first = Number(match[1]);
    const last = Number(match[2] ?? match[1]);
    const low = Math.min(first, last);
    const high = Math.max(first, last);
    if (high >= MASK_BITS) return null;
    mask |= maxValue(high - low + 1) << BigInt(low);
  }
  return mask;
}
