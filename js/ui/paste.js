// Pasting anywhere outside a field: work out what the text is and open it in the
// right place.

import { parseIpv4, parseIpv6, parseMac } from '../lib/addresses.js';
import { parseSize } from '../lib/sizes.js';
import { pasteNumber, showMessage } from './converter.js';
import { showToast } from './dom.js';
import { pasteDump } from './hexdump.js';
import { loadReading } from './readings.js';
import { rememberNumber } from './recent.js';

// Each is tried in turn. A size needs a unit, or it would take every plain number.
// E has to be written EB, because 1e on its own is a hex number.
const READINGS = [
  { kind: 'ipv4', name: 'IPv4 address', parse: parseIpv4 },
  { kind: 'mac', name: 'MAC address', parse: (text) => parseMac(text) },
  { kind: 'ipv6', name: 'IPv6 address', parse: parseIpv6 },
  {
    kind: 'size',
    name: 'a size',
    parse: (text) => (/[kmgtp]|ei?b$/i.test(text) ? parseSize(text) : null),
  },
];

const FIELD = 'input:not([type=checkbox]), textarea, [contenteditable]';

const looksLikeDump = (text) =>
  text.includes('\n') ||
  /\\x[0-9a-f]{2}|0x[0-9a-f]+\s*,\s*0x|<Buffer |^:[0-9a-f]{10,}$/i.test(text) ||
  /^[0-9a-f]+:\s/i.test(text) ||
  /^(0x)?[0-9a-f]{4,}(\s+(0x)?[0-9a-f]{4,})+$/i.test(text);

function pasteAnything(text) {
  if (looksLikeDump(text)) {
    pasteDump(text);
    return;
  }
  for (const { kind, name, parse } of READINGS) {
    const value = parse(text);
    if (value === null) continue;
    loadReading(kind, value);
    rememberNumber();
    showMessage(`Pasted as ${name}.`);
    showToast(`Pasted ${name}`);
    return;
  }
  pasteNumber(text);
}

export function setUpPaste() {
  document.addEventListener('paste', (event) => {
    if (event.target.closest?.(FIELD)) return;
    const text = event.clipboardData?.getData('text').trim();
    if (!text) return;
    event.preventDefault();
    pasteAnything(text);
  });
}
