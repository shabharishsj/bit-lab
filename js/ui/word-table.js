// The table of words in the Hex dump card. A large file has far too many rows to
// draw at once, so only the ones in view are, with an empty row above and below
// that is as tall as the ones left out.

import { isPrintable } from '../lib/bytes.js';
import { byId, escapeHtml, formatByte, formatFullHex, formatHex } from './dom.js';

const BYTES_PER_ROW = 16;
const MOST_ROWS = 400; // up to this many are simply all drawn
const EXTRA_ROWS = 30; // drawn above and below what's in view

// Runs of bytes, each with the row and the position it starts at. A position
// counts bytes from the top of the table, and links words to the text below.
let segments = [];
let rowCount = 0;
let wordBytes = 4;
let rowHeight = 51; // measured once there are rows
let firstDrawn = 0;
let pressedStart = null; // the position of the word that was last loaded

const box = () => byId('word-table');
const toAscii = (bytes) =>
  bytes.map((byte) => (isPrintable(byte) ? String.fromCharCode(byte) : '.')).join('');

// ---------- One row ----------

function wordCell(bytes, offset, start) {
  if (!bytes.length) return '<td></td>';
  const word = bytes.map(formatByte).join('');
  const pressed = start === pressedStart ? ' aria-pressed="true"' : '';
  return `
    <td>
      <button data-word="${word}" data-start="${start}" data-end="${start + bytes.length}"
        aria-label="Load ${word} from offset 0x${formatHex(offset)}"${pressed}>${word}</button>
    </td>`;
}

const findSegment = (row) => segments.findLast(({ firstRow }) => firstRow <= row);

function rowHtml(row) {
  const segment = findSegment(row);
  const index = (row - segment.firstRow) * BYTES_PER_ROW;
  const bytes = Array.from(segment.bytes.slice(index, index + BYTES_PER_ROW));
  const offset = segment.offset + BigInt(index);
  const position = segment.position + index;

  let cells = '';
  for (let i = 0; i < BYTES_PER_ROW; i += wordBytes) {
    cells += wordCell(bytes.slice(i, i + wordBytes), offset + BigInt(i), position + i);
  }
  return `
    <tr>
      <td class="mono">${formatFullHex(offset, 16)}</td>
      ${cells}
      <td class="ascii">${escapeHtml(toAscii(bytes))}</td>
    </tr>`;
}

// ---------- The table ----------

const spacer = (rows) =>
  rows > 0 ? `<tr class="spacer" style="height: ${rows * rowHeight}px"></tr>` : '';

function drawRows(first) {
  const isWhole = rowCount <= MOST_ROWS;
  const inView = Math.ceil(box().clientHeight / rowHeight);
  const last = isWhole ? rowCount : Math.min(rowCount, first + inView + 2 * EXTRA_ROWS);
  firstDrawn = isWhole ? 0 : first;

  let rows = '';
  for (let row = firstDrawn; row < last; row++) rows += rowHtml(row);
  box().querySelector('tbody').innerHTML = spacer(firstDrawn) + rows + spacer(rowCount - last);
}

/** Draw the rows around where the table is scrolled to, if that has changed enough. */
function followScrolling() {
  if (rowCount <= MOST_ROWS) return;
  const first = Math.max(0, Math.floor(box().scrollTop / rowHeight) - EXTRA_ROWS);
  if (Math.abs(first - firstDrawn) >= EXTRA_ROWS / 2 || (first === 0 && firstDrawn > 0)) {
    drawRows(first);
  }
}

/** Show these runs of bytes, each { offset, bytes }, in words of `newWordBytes`. */
export function showWords(runs, newWordBytes) {
  wordBytes = newWordBytes;
  rowCount = 0;
  let position = 0;
  segments = runs.map(({ offset, bytes }) => {
    const segment = { offset, bytes, position, firstRow: rowCount };
    rowCount += Math.ceil(bytes.length / BYTES_PER_ROW);
    position += bytes.length;
    return segment;
  });
  if (!rowCount) {
    box().innerHTML = '';
    return;
  }

  let headings = '';
  for (let i = 0; i < BYTES_PER_ROW; i += wordBytes) {
    headings += `<th class="mono">+${formatHex(i)}</th>`;
  }
  const { scrollTop } = box();
  box().innerHTML = `
    <table>
      <thead><tr><th>Offset</th>${headings}<th>ASCII</th></tr></thead>
      <tbody></tbody>
    </table>`;
  drawRows(0);
  rowHeight = box().querySelector('tbody tr').getBoundingClientRect().height || rowHeight;
  if (rowCount > MOST_ROWS) {
    drawRows(0); // again, now that the height of a row is known
    box().scrollTop = scrollTop;
    followScrolling();
  }
}

/** Forget which word was loaded, for when the bytes are different ones. */
export function clearPressedWord() {
  pressedStart = null;
}

/** Mark a word as the one that was loaded. It stays marked when it's scrolled away and back. */
export function pressWord(button) {
  box().querySelector('[aria-pressed]')?.removeAttribute('aria-pressed');
  button.setAttribute('aria-pressed', 'true');
  pressedStart = Number(button.dataset.start);
}

export function setUpWordTable() {
  box().addEventListener('scroll', () => requestAnimationFrame(followScrolling));
}
