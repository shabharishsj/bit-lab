// One dump from each tool or style the reader should understand, and the bytes
// it holds. To support a new format, add it here first, then make it pass.
//
// `expected` lists each run of bytes as "offset:bytes", both in hex.

// Most examples show the same bytes: "Hello, world!", some binary data, "added".
const ROW_1 = '48656c6c6f2c20776f726c6421000000';
const ROW_2 = 'c0a801643fc00000deadbeef12345678';
const ROW_3 = '6164646564';
const ALL = ROW_1 + ROW_2 + ROW_3;
const ZEROS = '00'.repeat(16);

export const DUMP_EXAMPLES = [
  // ---------- Command line tools ----------
  {
    from: 'xxd',
    text: `
00000000: 4865 6c6c 6f2c 2077 6f72 6c64 2100 0000  Hello, world!...
00000010: c0a8 0164 3fc0 0000 dead beef 1234 5678  ...d?........4Vx
00000020: 6164 6465 64                             added`,
    expected: [`0:${ALL}`],
  },
  {
    from: 'xxd -g1',
    text: `
00000000: 48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00  Hello, world!...
00000010: c0 a8 01 64 3f c0 00 00 de ad be ef 12 34 56 78  ...d?........4Vx
00000020: 61 64 64 65 64                                   added`,
    expected: [`0:${ALL}`],
  },
  {
    from: 'xxd -g4 -u',
    text: `
00000000: 48656C6C 6F2C2077 6F726C64 21000000  Hello, world!...
00000010: C0A80164 3FC00000 DEADBEEF 12345678  ...d?........4Vx
00000020: 61646465 64                          added`,
    expected: [`0:${ALL}`],
  },
  {
    from: 'xxd -p',
    text: `
48656c6c6f2c20776f726c6421000000c0a801643fc00000deadbeef1234
56786164646564`,
    expected: [`0:${ALL}`],
  },
  {
    from: 'xxd -i',
    text: `
unsigned char s_bin[] = {
  0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x2c, 0x20, 0x77, 0x6f, 0x72, 0x6c, 0x64,
  0x21, 0x00, 0x00, 0x00
};
unsigned int s_bin_len = 16;`,
    expected: [`0:${ROW_1}`],
  },
  {
    from: 'xxd -b',
    text: `
00000000: 01001000 01100101 01101100 01101100 01101111 00101100  Hello,
00000006: 00100000 01110111 01101111 01110010 01101100 01100100   world`,
    expected: [`0:${ROW_1.slice(0, 24)}`],
  },
  {
    from: 'xxd -a, with repeated lines left out',
    text: `
00000000: 4865 6c6c 6f2c 2077 6f72 6c64 2100 0000  Hello, world!...
00000010: 0000 0000 0000 0000 0000 0000 0000 0000  ................
*
00000040: 656e 64                                  end`,
    expected: [`0:${ROW_1}${ZEROS.repeat(3)}656e64`],
  },
  {
    from: 'hexdump -C, with its closing offset',
    text: `
00000000  48 65 6c 6c 6f 2c 20 77  6f 72 6c 64 21 00 00 00  |Hello, world!...|
00000010  c0 a8 01 64 3f c0 00 00  de ad be ef 12 34 56 78  |...d?........4Vx|
00000020  61 64 64 65 64                                    |added|
00000025`,
    expected: [`0:${ALL}`],
  },
  {
    from: 'hexdump, in its default layout',
    text: `
0000000 6548 6c6c 2c6f 7720 726f 646c 0021 0000
0000010 a8c0 6401 c03f 0000 adde efbe 3412 7856
0000020`,
    expected: ['0:65486c6c2c6f7720726f646c00210000a8c06401c03f0000addeefbe34127856'],
  },
  {
    from: 'od -t x1, which counts in octal',
    text: `
0000000 48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00
0000020 c0 a8 01 64 3f c0 00 00 de ad be ef 12 34 56 78
0000040 61 64 64 65 64
0000045`,
    expected: [`0:${ALL}`],
  },
  {
    from: 'od -t x1, with repeated lines left out',
    text: `
0000000 48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00
0000020 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
*
0000100 65 6e 64
0000103`,
    expected: [`0:${ROW_1}${ZEROS.repeat(3)}656e64`],
  },
  {
    from: 'od -A d, which counts in decimal',
    text: `
0000000 48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00
0000016 c0 a8 01 64 3f c0 00 00 de ad be ef 12 34 56 78
0000032 61 64 64 65 64
0000037`,
    expected: [`0:${ALL}`],
  },
  {
    from: 'od -A x -t x1z',
    text: `
000000 48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00  >Hello, world!...<
000010 c0 a8 01 64 3f c0 00 00 de ad be ef 12 34 56 78  >...d?........4Vx<
000020 61 64 64 65 64                                   >added<
000025`,
    expected: [`0:${ALL}`],
  },
  {
    from: 'od -A n, with no offsets',
    text: `
 48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00
 c0 a8 01 64 3f c0 00 00 de ad be ef 12 34 56 78
 61 64 64 65 64`,
    expected: [`0:${ALL}`],
  },
  {
    from: 'PowerShell Format-Hex',
    text: `
           Path: C:\\data\\s.bin

           00 01 02 03 04 05 06 07 08 09 0A 0B 0C 0D 0E 0F

00000000   48 65 6C 6C 6F 2C 20 77 6F 72 6C 64 21 00 00 00  Hello, world!...
00000010   C0 A8 01 64 3F C0 00 00 DE AD BE EF 12 34 56 78  À¨.d?À..Þ­¾ï.4Vx
00000020   61 64 64 65 64                                   added           `,
    expected: [`0:${ALL}`],
  },
  {
    from: 'PowerShell 7 Format-Hex',
    text: `
   Label: String (System.String) <2944BEC3>

          Offset Bytes                                           Ascii
                 00 01 02 03 04 05 06 07 08 09 0A 0B 0C 0D 0E 0F
          ------ ----------------------------------------------- -----
0000000000000000 48 65 6C 6C 6F 2C 20 77 6F 72 6C 64 21 00 00 00 Hello, world!���
0000000000000010 61 64 64 65 64                                  added`,
    expected: [`0:${ROW_1}${ROW_3}`],
  },
  {
    from: 'PowerShell BitConverter',
    text: '48-65-6C-6C-6F-2C-20-77-6F-72-6C-64-21-00-00-00',
    expected: [`0:${ROW_1}`],
  },
  {
    from: 'certutil -encodehex',
    text: `
0000\t48 65 6c 6c 6f 2c 20 77  6f 72 6c 64 21 00 00 00   Hello, world!...
0010\tc0 a8 01 64 3f c0 00 00  de ad be ef 12 34 56 78   ...d?........4Vx
0020\t61 64 64 65 64                                     added`,
    expected: [`0:${ALL}`],
  },
  {
    from: 'hexyl',
    text: `
┌────────┬─────────────────────────┬─────────────────────────┬────────┬────────┐
│00000000│ 48 65 6c 6c 6f 2c 20 77 ┊ 6f 72 6c 64 21 00 00 00 │Hello, w┊orld!⋄⋄⋄│
│00000010│ 61 64 64 65 64          ┊                         │added   ┊        │
└────────┴─────────────────────────┴─────────────────────────┴────────┴────────┘`,
    expected: [`0:${ROW_1}${ROW_3}`],
  },
  {
    from: 'openssl, with a dash after the offset and in the middle',
    text: `
0000 - 48 65 6c 6c 6f 2c 20 77-6f 72 6c 64 21 00 00 00   Hello, world!...
0010 - c0 a8 01 64 3f c0 00 00-de ad be ef 12 34 56 78   ...d?........4Vx
0020 - 61 64 64 65 64                                    added`,
    expected: [`0:${ALL}`],
  },
  {
    from: 'openssl keys, with colons between bytes',
    text: `
    48:65:6c:6c:6f:2c:20:77:6f:72:6c:64:21:00:00:
    00:c0:a8:01:64`,
    expected: [`0:${ROW_1}c0a80164`],
  },

  // ---------- Debuggers and binary tools ----------
  {
    from: 'gdb x/xb, with symbols',
    text: `
0x7ffe10 <buffer>:\t0x48\t0x65\t0x6c\t0x6c\t0x6f\t0x2c\t0x20\t0x77
0x7ffe18 <buffer+8>:\t0x6f\t0x72\t0x6c\t0x64\t0x21\t0x00\t0x00\t0x00`,
    expected: [`7ffe10:${ROW_1}`],
  },
  {
    from: 'gdb x/xw, which drops leading zeros',
    text: `
0x7ffe10 <buffer>:\t0x12345678\t0x00000001
0x7ffe18 <buffer+8>:\t0x2`,
    expected: ['7ffe10:123456780000000100000002'],
  },
  {
    from: 'lldb memory read',
    text: `
0x16fdff2c0: 48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00  Hello, world!...
0x16fdff2d0: 61 64 64 65 64                                   added`,
    expected: [`16fdff2c0:${ROW_1}${ROW_3}`],
  },
  {
    from: 'WinDbg db, with a backtick in the address and a dash in the middle',
    text: `
0:000> db 00007ff6\`1a2b3c40
00007ff6\`1a2b3c40  48 65 6c 6c 6f 2c 20 77-6f 72 6c 64 21 00 00 00  Hello, world!...
00007ff6\`1a2b3c50  c0 a8 01 64 3f c0 00 00-de ad be ef 12 34 56 78  ...d?........4Vx`,
    expected: [`7ff61a2b3c40:${ROW_1}${ROW_2}`],
  },
  {
    from: 'WinDbg dq',
    text: `
00007ff6\`1a2b3c40  77202c6f\`6c6c6548 00000021\`646c726f
00007ff6\`1a2b3c50  00000000\`00000001 00000000\`00000002`,
    expected: ['7ff61a2b3c40:77202c6f6c6c654800000021646c726f00000000000000010000000000000002'],
  },
  {
    from: 'DOS debug, with segment:offset addresses',
    text: `
0B3F:0100  48 65 6C 6C 6F 2C 20 77-6F 72 6C 64 21 00 00 00   Hello, world!...
0B3F:0110  61 64 64 65 64                                    added`,
    expected: [`100:${ROW_1}${ROW_3}`],
  },
  {
    from: 'objdump -s',
    text: `
s.bin:     file format binary

Contents of section .data:
 0000 48656c6c 6f2c2077 6f726c64 21000000  Hello, world!...
 0010 c0a80164 3fc00000 deadbeef 12345678  ...d?........4Vx
 0020 61646465 64                          added           `,
    expected: [`0:${ALL}`],
  },
  {
    from: 'objdump -d, with instructions on the right',
    text: `
0000000000401000 <main>:
  401000:\t55                   \tpush   %rbp
  401001:\t48 89 e5             \tmov    %rsp,%rbp
  401004:\t00 c3                \tadd    %al,%bl`,
    expected: ['401000:554889e500c3'],
  },
  {
    from: 'readelf -x, with one space before the text',
    text: `
Hex dump of section '.rodata':
  0x00002000 48656c6c 6f2c2077 6f726c64 21000000 Hello, world!...
  0x00002010 61646465 64                         added`,
    expected: [`2000:${ROW_1}${ROW_3}`],
  },
  {
    from: 'IDA, with a segment name',
    text: `
.text:00401000  48 65 6C 6C 6F 2C 20 77  6F 72 6C 64 21 00 00 00  Hello, world!...
.text:00401010  61 64 64 65 64                                    added`,
    expected: [`401000:${ROW_1}${ROW_3}`],
  },
  {
    from: 'HxD, with a header line',
    text: `
Offset(h) 00 01 02 03 04 05 06 07 08 09 0A 0B 0C 0D 0E 0F

00000000  48 65 6C 6C 6F 2C 20 77 6F 72 6C 64 21 00 00 00  Hello, world!...
00000010  61 64 64 65 64                                   added`,
    expected: [`0:${ROW_1}${ROW_3}`],
  },
  {
    from: 'a header of single digits',
    text: `
           0  1  2  3  4  5  6  7  8  9  a  b  c  d  e  f  0123456789abcdef
00000000: 48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00  Hello, world!...`,
    expected: [`0:${ROW_1}`],
  },
  {
    from: 'U-Boot md',
    text: `
82000000: 48656c6c 6f2c2077 6f726c64 21000000    Hello, world!...
82000010: c0a80164 3fc00000 deadbeef 12345678    ...d?........4Vx`,
    expected: [`82000000:${ROW_1}${ROW_2}`],
  },
  {
    from: 'pairs of address and value',
    text: `
0x1000 0x12
0x1004 0x34`,
    expected: ['1000:0000001200000034'],
  },
  {
    from: 'a mainframe dump, with its text in EBCDIC',
    text: `
+0000  C8C5D3D3 D640E6D6 D9D3C440 F1F2F340  *HELLO WORLD 123 *
+0010  C1C2C3                               *ABC*`,
    expected: ['0:c8c5d3d3d640e6d6d9d3c440f1f2f340c1c2c3'],
  },

  // ---------- Networks and logs ----------
  {
    from: 'tcpdump -X',
    text: `
12:30:45.123456 IP 10.0.0.1.443 > 10.0.0.2.5000: Flags [P.], length 32
\t0x0000:  4865 6c6c 6f2c 2077 6f72 6c64 2100 0000  Hello,.world!...
\t0x0010:  c0a8 0164 3fc0 0000 dead beef 1234 5678  ...d?........4Vx`,
    expected: [`0:${ROW_1}${ROW_2}`],
  },
  {
    from: 'Wireshark, copied as hex and text',
    text: `
0000   48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00   Hello, world!...
0010   61 64 64 65 64                                    added`,
    expected: [`0:${ROW_1}${ROW_3}`],
  },
  {
    from: 'Wireshark, copied as a C array',
    text: `
/* Frame (21 bytes) */
static const unsigned char pkt1[21] = {
0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x2c, 0x20, 0x77, /* Hello, w */
0x6f, 0x72, 0x6c, 0x64, 0x21, 0x00, 0x00, 0x00, /* orld!... */
0x61, 0x64, 0x64, 0x65, 0x64                    /* added */
};`,
    expected: [`0:${ROW_1}${ROW_3}`],
  },
  {
    from: 'Wireshark, copied as an escaped string',
    text: `
"\\x48\\x65\\x6c\\x6c\\x6f\\x2c\\x20\\x77" \\
"\\x6f\\x72\\x6c\\x64\\x21\\x00\\x00\\x00"`,
    expected: [`0:${ROW_1}`],
  },
  {
    from: 'the Linux kernel log',
    text: `
[  123.456789] mydrv: 00000000: 48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00  Hello, world!...
[  123.456801] mydrv: 00000010: 61 64 64 65 64                                   added`,
    expected: [`0:${ROW_1}${ROW_3}`],
  },
  {
    from: 'the Linux kernel log, with no offsets',
    text: `
[  123.456789] mydrv: 48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00
[  123.456801] mydrv: 61 64 64 65 64`,
    expected: [`0:${ROW_1}${ROW_3}`],
  },
  {
    from: 'the Linux kernel log, from a driver whose name is hex',
    text: `
[   12.5] bad: 00000000: 48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00
[   12.5] bad: 00000010: 61 64 64 65 64`,
    expected: [`0:${ROW_1}${ROW_3}`],
  },
  {
    from: 'syslog, with a date and a process',
    text: `
Dec 12 10:11:12 host kernel: rx: 00000000: 48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00
Dec 12 10:11:12 host kernel: rx: 00000010: 61 64 64 65 64`,
    expected: [`0:${ROW_1}${ROW_3}`],
  },
  {
    from: 'an application log with full timestamps',
    text: `
2024-01-02 10:11:12.123 DEBUG 0000: 48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00
2024-01-02 10:11:12.124 DEBUG 0010: 61 64 64 65 64`,
    expected: [`0:${ROW_1}${ROW_3}`],
  },
  {
    from: 'Netty, in a drawn table',
    text: `
         +-------------------------------------------------+
         |  0  1  2  3  4  5  6  7  8  9  a  b  c  d  e  f |
+--------+-------------------------------------------------+----------------+
|00000000| 48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00 |Hello, world!...|
|00000010| 61 64 64 65 64                                  |added           |
+--------+-------------------------------------------------+----------------+`,
    expected: [`0:${ROW_1}${ROW_3}`],
  },

  // ---------- Source code ----------
  {
    from: 'a C array on one line, with no spaces',
    text: 'uint8_t key[4] = {0x48,0x65,0x6c,0x6c};',
    expected: ['0:48656c6c'],
  },
  {
    from: 'a C array of words, with the index in comments',
    text: `
static const u32 table[] = {
  /* 0x00 */ 0x48656c6c, 0x6f2c2077,
  /* 0x08 */ 0x6f726c64, 0x21000000, // end
};`,
    expected: [`0:${ROW_1}`],
  },
  {
    from: 'a Python list',
    text: 'data = [0x48, 0x65, 0x6c, 0x6c, 0x6f]',
    expected: ['0:48656c6c6f'],
  },
  {
    from: 'Python bytes, which mix letters with escapes',
    text: "b'Hello, world!\\x00\\x00\\x00\\xc0\\xa8\\x01d\\n'",
    expected: [`0:${ROW_1}c0a801640a`],
  },
  {
    from: 'a Node.js Buffer',
    text: '<Buffer 48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00>',
    expected: [`0:${ROW_1}`],
  },
  {
    from: 'assembly, with an h after each value',
    text: `
msg  db 48h, 65h, 6Ch, 6Ch
     db 0C0h, 0A8h, 01h, 64h`,
    expected: ['0:48656c6cc0a80164'],
  },
  {
    from: 'assembly, with a $ before each value',
    text: '.byte $48,$65,$6c,$6c',
    expected: ['0:48656c6c'],
  },
  {
    from: 'a URL, with % before each value',
    text: '%48%65%6c%6c%6f',
    expected: ['0:48656c6c6f'],
  },

  // ---------- Firmware files ----------
  {
    from: 'Intel HEX',
    text: `
:1001000048656C6C6F2C20776F726C642100000066
:050110006164646564F8
:00000001FF`,
    expected: [`100:${ROW_1}${ROW_3}`],
  },
  {
    from: 'Intel HEX, with a high address',
    text: `
:020000040800F2
:0400000048656C6C77
:00000001FF`,
    expected: ['8000000:48656c6c'],
  },
  {
    from: 'Motorola S-records',
    text: `
S00600004844521B
S113010048656C6C6F2C20776F726C642100000062
S10801106164646564F4
S9030000FC`,
    expected: [`100:${ROW_1}${ROW_3}`],
  },

  // ---------- Plain values ----------
  {
    from: 'one long string',
    text: ALL,
    expected: [`0:${ALL}`],
  },
  {
    from: 'one long string with 0x in front',
    text: `0x${ALL}`,
    expected: [`0:${ALL}`],
  },
  {
    from: 'bytes on one line',
    text: '48 65 6c 6c 6f',
    expected: ['0:48656c6c6f'],
  },
  {
    from: 'words on several lines',
    text: `
4865 6c6c 6f2c 2077
6f72 6c64 2100 0000`,
    expected: [`0:${ROW_1}`],
  },
  {
    from: '32-bit words on several lines',
    text: `
48656c6c 6f2c2077 6f726c64 21000000
c0a80164 3fc00000 deadbeef 12345678`,
    expected: [`0:${ROW_1}${ROW_2}`],
  },
  {
    from: 'words with a text column but no offsets',
    text: `
48656c6c 6f2c2077 6f726c64 21000000  Hello, world!...
c0a80164 3fc00000 deadbeef 12345678  ...d?........4Vx`,
    expected: [`0:${ROW_1}${ROW_2}`],
  },
  {
    from: 'bytes between commas',
    text: '48,65,6c,6c,6f',
    expected: ['0:48656c6c6f'],
  },

  // ---------- Small differences ----------
  {
    from: 'real data that counts up like a heading',
    text: `
00 01 02 03 04 05 06 07
08 09 0a 0b 0c 0d 0e 0f`,
    expected: ['0:000102030405060708090a0b0c0d0e0f'],
  },
  {
    from: 'words of 0s and 1s, which are not binary',
    text: `
0000: 00000000 00000001 00000010 00000011
0010: 00000100 00000101 00000110 00000111`,
    expected: ['0:0000000000000001000000100000001100000100000001010000011000000111'],
  },
  {
    from: 'text that looks like more hex, with one space before it',
    text: `
0x00002000 64656164 62656566 64656164 62656566 deadbeefdeadbeef
0x00002010 64656164 62656566 64656164 62656566 deadbeefdeadbeef`,
    expected: [`2000:${'6465616462656566'.repeat(4)}`],
  },
  {
    from: 'Windows line endings',
    text: '0000: 4865 6c6c\r\n0004: 6f21\r\n',
    expected: ['0:48656c6c6f21'],
  },
  {
    from: 'lines that start somewhere other than 0',
    text: `
0000160 48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00
0000200 61 64 64 65 64
0000205`,
    expected: [`70:${ROW_1}${ROW_3}`], // od again: octal 160 is hex 70
  },
  {
    from: 'a dump with a gap in it',
    text: `
0000: 4142
0100: 4344`,
    expected: ['0:4142', '100:4344'],
  },
  {
    from: 'a dump quoted in an email',
    text: `
> 0000: 48 65 6c 6c 6f 2c 20 77 6f 72 6c 64 21 00 00 00  Hello, world!...
> 0010: 61 64 64 65 64                                   added`,
    expected: [`0:${ROW_1}${ROW_3}`],
  },
  {
    from: 'a dump in a Markdown block',
    text: '```\n0000: 48 65 6c 6c\n0004: 6f\n```',
    expected: ['0:48656c6c6f'],
  },
  {
    from: 'a text column made of hex digits',
    text: `
0000: 6465 6164 6265 6566  deadbeef
0008: 6164 6465 6400 0000  added...`,
    expected: ['0:64656164626565666164646564000000'],
  },
];
