// Links that carry a number, such as ...#value=0x12345678&bits=32. It's after the
// "#", which browsers keep to themselves, so the number is never sent to a server.

import { WIDTHS, maxValue } from './numbers.js';

/** The part of a link from "#" on. */
export function writeLinkHash({ value, width, signed }) {
  const details = new URLSearchParams({ value: `0x${value.toString(16)}`, bits: width });
  if (signed) details.set('signed', '1');
  return `#${details}`;
}

/** The number in a link as { value, width, signed }, or null if there isn't a valid one. */
export function readLinkHash(hash) {
  const details = new URLSearchParams(hash.replace(/^#/, ''));
  const digits = details.get('value') ?? '';
  const width = Number(details.get('bits'));
  if (!/^0x[0-9a-f]{1,32}$/i.test(digits) || !WIDTHS.includes(width)) return null;

  const value = BigInt(digits);
  if (value > maxValue(width)) return null;
  return { value, width, signed: details.get('signed') === '1' };
}
