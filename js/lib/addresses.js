// Other ways to read the same number: ASCII text, IPv4, IPv6 and MAC addresses.
// Every parser returns a BigInt, or null when the text isn't a complete value.

import { byteToHex, isPrintable } from './bytes.js';
import { toBytes } from './numbers.js';

const joinValues = (values, bits) =>
  values.reduce((total, value) => (total << BigInt(bits)) | BigInt(value), 0n);

// ---------- ASCII ----------

// Bytes with no letter or symbol are written as \x and two hex digits.
const ASCII_PIECE = /\\x[0-9a-f]{2}|[^]/gi;
const MAX_ASCII_BYTES = 16;

/** Split ASCII text into single characters and \x00 style escapes. */
export const splitAscii = (text) => text.match(ASCII_PIECE) ?? [];

export const isEscape = (piece) => piece.length === 4;

/** The bytes of a value without leading zeros, which only fill the number out. */
export function significantBytes(value) {
  const bytes = toBytes(value, 128);
  const first = bytes.findIndex((byte) => byte !== 0);
  return first < 0 ? [0] : bytes.slice(first);
}

export function parseAscii(text) {
  const bytes = splitAscii(text).map((piece) =>
    isEscape(piece) ? parseInt(piece.slice(2), 16) : piece.charCodeAt(0),
  );
  const isAscii = !/[^\x00-\x7f]/.test(text);
  if (!bytes.length || bytes.length > MAX_ASCII_BYTES || !isAscii) return null;
  return joinValues(bytes, 8);
}

export function formatAscii(value, formatByte = byteToHex) {
  let text = '';
  // Work backwards, so a real backslash that would read as an escape can be escaped.
  for (const byte of significantBytes(value).reverse()) {
    const startsEscape = byte === 0x5c && /^x[0-9a-f]{2}/i.test(text);
    const keep = isPrintable(byte) && !startsEscape;
    text = (keep ? String.fromCharCode(byte) : `\\x${formatByte(byte)}`) + text;
  }
  return text;
}

/** Only the letters and symbols, for copying. */
export const printableText = (value) =>
  String.fromCharCode(...significantBytes(value).filter(isPrintable));

// ---------- IPv4 ----------

export function parseIpv4(text) {
  // No leading zeros: 010 means 8 to some tools and 10 to others.
  if (!/^(0|[1-9]\d{0,2})(\.(0|[1-9]\d{0,2})){3}$/.test(text)) return null;
  const parts = text.split('.').map(Number);
  return parts.some((part) => part > 255) ? null : joinValues(parts, 8);
}

export const formatIpv4 = (value) => toBytes(value, 32).join('.');

// ---------- IPv6 ----------

export function parseIpv6(text) {
  // The last 32 bits may be written as IPv4, as in ::ffff:10.0.0.1
  const mixed = text.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (mixed) {
    const ipv4 = parseIpv4(mixed[2]);
    if (ipv4 === null) return null;
    text = `${mixed[1]}${(ipv4 >> 16n).toString(16)}:${(ipv4 & 0xffffn).toString(16)}`;
  }
  if (!text.includes(':')) return null;

  const halves = text.split('::').map((half) => (half ? half.split(':') : []));
  if (halves.length > 2) return null;

  const isShortened = halves.length === 2;
  const groups = halves.flat();
  if (groups.some((group) => !/^[0-9a-f]{1,4}$/i.test(group))) return null;
  if (isShortened ? groups.length > 7 : groups.length !== 8) return null;

  const zeros = Array(8 - groups.length).fill('0');
  const allGroups = isShortened ? [...halves[0], ...zeros, ...halves[1]] : groups;
  return joinValues(allGroups.map((group) => parseInt(group, 16)), 16);
}

export function formatIpv6(value) {
  const groups = [];
  for (let shift = 112; shift >= 0; shift -= 16) {
    groups.push(((value >> BigInt(shift)) & 0xffffn).toString(16));
  }

  // The longest run of zero groups becomes "::", but never a single group.
  let longest = { start: 0, length: 1 };
  for (let start = 0; start < groups.length; start++) {
    let length = 0;
    while (groups[start + length] === '0') length++;
    if (length > longest.length) longest = { start, length };
  }
  if (longest.length < 2) return groups.join(':');

  const before = groups.slice(0, longest.start).join(':');
  const after = groups.slice(longest.start + longest.length).join(':');
  return `${before}::${after}`;
}

// ---------- MAC ----------

/**
 * Accepts 00:1a:2b:3c:4d:5e, 00-1a-2b-3c-4d-5e and 001a.2b3c.4d5e.
 * Twelve digits with no separators count only with `allowPlain`, because on
 * their own they could be any hex number.
 */
export function parseMac(text, { allowPlain = false } = {}) {
  const isPairs =
    /^[0-9a-f]{1,2}(:[0-9a-f]{1,2}){5}$/i.test(text) ||
    /^[0-9a-f]{1,2}(-[0-9a-f]{1,2}){5}$/i.test(text);
  if (isPairs) return joinValues(text.split(/[:-]/).map((pair) => parseInt(pair, 16)), 8);

  const isDotted = /^[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}$/i.test(text);
  const isPlain = allowPlain && /^[0-9a-f]{12}$/i.test(text);
  return isDotted || isPlain ? BigInt(`0x${text.replace(/\./g, '')}`) : null;
}

export const formatMac = (value, formatByte = byteToHex) =>
  toBytes(value, 48).map(formatByte).join(':');
