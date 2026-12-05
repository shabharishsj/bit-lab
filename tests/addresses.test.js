import {
  formatAscii,
  formatIpv4,
  formatIpv6,
  formatMac,
  parseAscii,
  parseIpv4,
  parseIpv6,
  parseMac,
  printableText,
} from '../js/lib/addresses.js';
import { describe, equal, seededRandom } from './harness.js';

describe('Text and addresses', (test) => {
  test('reads and writes ASCII', () => {
    equal(parseAscii('Hi!'), 0x486921n);
    equal(formatAscii(0x486921n), 'Hi!');
    equal(formatAscii(0x41000an), 'A\\x00\\x0a');
    equal(printableText(0x41000a42n), 'AB');
    equal(parseAscii(''), null);
    equal(parseAscii('café'), null);
    equal(parseAscii('12345678901234567'), null); // 17 bytes
  });

  test('gets every byte back from ASCII, even next to a backslash', () => {
    const random = seededRandom(2);
    const awkward = Array.from('\\x4100', (character) => character.charCodeAt(0));
    for (let i = 0; i < 2000; i++) {
      const length = 1 + random(16);
      let value = BigInt(1 + random(255)); // leading zero bytes aren't kept
      for (let j = 1; j < length; j++) {
        const byte = random(2) ? random(256) : awkward[random(awkward.length)];
        value = (value << 8n) | BigInt(byte);
      }
      equal(parseAscii(formatAscii(value)), value);
    }
  });

  test('reads and writes IPv4', () => {
    equal(parseIpv4('192.168.1.100'), 0xc0a80164n);
    equal(formatIpv4(0xc0a80164n), '192.168.1.100');
    for (const text of ['1.2.3', '1.2.3.256', '010.0.0.1', '1.2.3.4.5', '1.2.3.']) {
      equal(parseIpv4(text), null, text);
    }
  });

  test('shortens IPv6 the way RFC 5952 says to', () => {
    for (const [value, text] of [
      [0n, '::'],
      [1n, '::1'],
      [0x20010db8000000000000000000000001n, '2001:db8::1'],
      [0x20010db8000000010001000100010001n, '2001:db8:0:1:1:1:1:1'], // not for one group
      [0x20010000000000010000000000000001n, '2001:0:0:1::1'], // the longest run
      [0x20010db8000000000001000000000001n, '2001:db8::1:0:0:1'], // the first of two
    ]) {
      equal(formatIpv6(value), text);
      equal(parseIpv6(text), value, text);
    }
  });

  test('reads other ways to write IPv6, and rejects broken ones', () => {
    equal(parseIpv6('2001:0DB8:0:0:0:0:0:1'), 0x20010db8000000000000000000000001n);
    equal(parseIpv6('::ffff:10.0.0.1'), 0xffff0a000001n);
    for (const text of ['', '1', ':', '1:2', '1::2::3', '12345::', '1:2:3:4:5:6:7:8:9', '::g']) {
      equal(parseIpv6(text), null, text);
    }
  });

  test('reads MAC addresses in three styles', () => {
    for (const text of ['00:1a:2b:3c:4d:5e', '0-1A-2b-3c-4d-5e', '001a.2b3c.4d5e']) {
      equal(parseMac(text), 0x1a2b3c4d5en, text);
    }
    equal(formatMac(0x1a2b3c4d5en), '00:1a:2b:3c:4d:5e');
    equal(parseMac('001a2b3c4d5e'), null);
    equal(parseMac('001a2b3c4d5e', { allowPlain: true }), 0x1a2b3c4d5en);
    equal(parseMac('00:1a:2b:3c:4d'), null);
    equal(parseMac('00:1a-2b:3c-4d:5e'), null);
  });
});
