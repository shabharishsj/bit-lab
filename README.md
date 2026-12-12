# Bit Lab

[![Tests](https://github.com/shabharishsj/bit-lab/actions/workflows/tests.yml/badge.svg)](https://github.com/shabharishsj/bit-lab/actions/workflows/tests.yml)

A web page for working with numbers at the bit level. Convert between hex, decimal and binary, read a number as text or an address, flip single bits, do C-style maths, and take hex dumps apart.

It runs entirely in the browser, with no framework, no build step and no server. What you type never leaves your computer.

![Bit Lab in its Night theme](images/screenshots/night.png)

## What it does

- **Convert** between hex, decimal, binary, little endian and a size from KB up to EB, signed or unsigned, up to 128 bits.
- **Copy link** gives an address that opens the page with your number in it. The number sits after the `#`, which browsers don't send to the server.
- **Text and addresses** shows the same number as ASCII, IPv4, IPv6 and MAC, and works in both directions.
- **Bits** lets you click a bit to flip it, or drag across some to read them as a number.
- **Calculate** takes expressions such as `(0x1234 >> 4) & 0xff`. It gives the exact answer, and warns you when unsigned C code would get a different one.
- **Bit operations** does AND, OR, XOR, shifts, rotates and masks, and highlights the bits that changed.
- **Hex dump** works out the format by itself: xxd, hexdump, od, PowerShell, tcpdump, Wireshark, gdb, WinDbg, objdump, kernel logs, mainframe dumps, C arrays, escaped strings, Intel HEX, S-records and plain hex, with or without offsets. You can edit the text of a dump and the hex changes with it.
- **Files** can be opened or dropped anywhere on the page, and the first 4 MB is shown. A file that holds a dump is read as one; any other file is shown byte by byte.

You can paste a number, an address or a whole dump anywhere on the page, and it opens in the right place.

## Themes

The picture at the top shows your number. In Light, each flower is one of the last 8 bits, and it opens when that bit is 1. In Night, each window is one of the last 32. In Funky, each cat is one of the last 8 and wakes up for a 1, and you can click a cat to flip its bit.

| Light | Funky |
| --- | --- |
| ![Light theme](images/screenshots/light.png) | ![Funky theme](images/screenshots/funky.png) |

## Running it

The page uses JavaScript modules, which browsers don't load from a file you double-click, so it needs a small local server. With Python installed:

```sh
python -m http.server 8000
```

Then open <http://localhost:8000>.

The fonts, Geist and Geist Mono, come from Google Fonts. Without a connection, the page uses your system's fonts.

## Tests

With the server running, open <http://localhost:8000/tests/>. There's nothing to install.

GitHub also runs them for every push, in Chromium, Firefox and WebKit, which Safari is built on. To do the same on your computer, see the top of [tests/run_in_browser.py](tests/run_in_browser.py).

Where I could, I tested against something independent. Random expressions are compared with JavaScript's own BigInt maths, every bit operation is compared with a slow version that works on one bit at a time, and random bytes are written out the way 20 different tools would and read back in. Other tests use the whole page the way a person would.

## How it's organised

```
index.html
css/
  base.css        layout, buttons and fields
  panels.css      the parts that belong to one panel
  themes.css      colours and pictures, but never sizes
js/
  main.js         starts everything
  state.js        the current number, undo and saved settings
  lib/            parsing and maths, with no page code
  ui/             one file for each panel, and what they share
tests/
```

To add a feature, start with [CONTRIBUTING.md](CONTRIBUTING.md), which explains how the parts connect.

Some decisions behind it:

- **Every number is a BigInt.** JavaScript's ordinary numbers lose accuracy above 53 bits.
- **The calculator works everything out twice**, once exactly and once keeping only the chosen number of bits. Comparing the two shows where C code would overflow.
- **Text columns in dumps are checked, not guessed.** Text such as `added` looks like hex, so it's only left out when it matches the bytes beside it.
- **Only the rows in view are drawn.** A 4 MB file has 262,144 rows, so the table draws the ones on screen and leaves empty space for the rest.
- **Dots in the editable dump text remember their bytes.** Each one is followed by an invisible Unicode character that says which byte it stands for, so editing around it loses nothing.
- **Themes can't change sizes or fonts**, so nothing moves when you switch. A test checks this.

## How it was made

I decided what it should do and how it should look, and tested it as I went. The code was written with Claude, Anthropic's AI assistant.

## Licence

[MIT](LICENSE)
