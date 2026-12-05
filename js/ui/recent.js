// The list of numbers that were entered, pasted or copied lately.

import { toSigned } from '../lib/numbers.js';
import { addRecent, clearRecent, onFormatChange, state } from '../state.js';
import { setNumber } from './converter.js';
import { byId, formatHex, on, showToast } from './dom.js';

function drawRecent() {
  byId('clear-recent').hidden = !state.recent.length;
  byId('recent-list').innerHTML =
    state.recent
      .map(({ value, width, signed }, i) => {
        const decimal = signed ? toSigned(value, width) : value;
        return `<button data-index="${i}"><code>0x${formatHex(value)}</code> = ${decimal}</button>`;
      })
      .join('') || 'Numbers you enter, paste, or copy show up here.';
}

export function rememberNumber() {
  if (addRecent()) drawRecent();
}

export function setUpRecent() {
  on('recent-list', 'click', (event) => {
    const button = event.target.closest('[data-index]');
    if (!button) return;
    const { value, width, signed } = state.recent[button.dataset.index];
    setNumber(value, { width, signed });
    showToast(`Loaded 0x${formatHex(value)}`);
  });

  on('clear-recent', 'click', () => {
    clearRecent();
    drawRecent();
  });

  onFormatChange(drawRecent);
  drawRecent();
}
