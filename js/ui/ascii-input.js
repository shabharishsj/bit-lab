// A text field that can also hold bytes with no letter, each shown as a small
// box with its hex value. An <input> can't do that, so this makes an editable
// element behave like one.
//
// Inside it, text nodes hold the letters and <i> elements hold the boxes. Its
// value is plain text, where a box is written as \x and two hex digits.

import { isEscape, splitAscii } from '../lib/addresses.js';
import { escapeHtml } from './dom.js';

// The cursor can only rest in text. This invisible character gives it a place
// next to a box that has no text beside it.
const CURSOR_SPOT = '\u200b';

const isText = (node) => node?.nodeType === Node.TEXT_NODE;
const isBox = (node) => node.nodeName === 'I';

function readText(element) {
  return Array.from(element.childNodes, (node) => {
    if (isText(node)) return node.data.replaceAll(CURSOR_SPOT, '').replaceAll('\u00a0', ' ');
    return isBox(node) ? `\\x${node.textContent}` : readText(node);
  }).join('');
}

/** Turn an editable element into a field with value, placeholder and select(). */
export function makeAsciiInput(element) {
  const hasBoxes = () => element.querySelector('i') !== null;

  function addCursorSpots() {
    for (const box of element.querySelectorAll('i')) {
      if (!isText(box.previousSibling)) box.before(CURSOR_SPOT);
      if (!isText(box.nextSibling)) box.after(CURSOR_SPOT);
    }
  }

  Object.defineProperties(element, {
    value: {
      get: () => readText(element),
      set: (text) => {
        element.innerHTML = splitAscii(text)
          .map((piece) =>
            isEscape(piece)
              ? `<i contenteditable="false">${piece.slice(2)}</i>`
              : escapeHtml(piece),
          )
          .join('');
        addCursorSpots();
      },
    },
    placeholder: {
      get: () => element.dataset.placeholder,
      set: (text) => {
        element.dataset.placeholder = text;
      },
    },
    select: { value: () => getSelection().selectAllChildren(element) },
  });

  // ---------- Moving the cursor ----------
  //
  // Left to themselves, browsers stop on the invisible characters and get stuck
  // beside boxes. So with boxes present, the arrow and delete keys are handled
  // here, one step at a time.

  const hasCursor = () => {
    const selection = getSelection();
    return (
      selection.rangeCount > 0 &&
      selection.isCollapsed &&
      element.contains(selection.anchorNode)
    );
  };

  /**
   * Everything the cursor can step over, each as the positions before and after
   * it, and how many of them the cursor has passed.
   */
  function readSteps() {
    const steps = [];
    element.childNodes.forEach((node, index) => {
      if (isText(node)) {
        for (let i = 0; i < node.length; i++) {
          if (node.data[i] !== CURSOR_SPOT) {
            steps.push({ start: [node, i], end: [node, i + 1] });
          }
        }
      } else if (isBox(node)) {
        steps.push({ start: [element, index], end: [element, index + 1] });
      }
    });

    const cursor = getSelection().getRangeAt(0);
    const passed = steps.filter((step) => cursor.comparePoint(...step.end) <= 0).length;
    return { steps, passed };
  }

  function placeCursor(steps, passed) {
    const before = steps[passed - 1];
    const after = steps[passed];
    const selection = getSelection();

    // Prefer a place in the text on either side.
    if (before && before.end[0] !== element) selection.collapse(...before.end);
    else if (after && after.start[0] !== element) selection.collapse(...after.start);
    else {
      const index = before ? before.end[1] : after.start[1] - 1;
      const spot = element.childNodes[index];
      selection.collapse(spot, spot.length);
    }
  }

  function tidy() {
    if (!hasBoxes() || !hasCursor()) {
      addCursorSpots();
      return;
    }
    const { passed } = readSteps();
    addCursorSpots();
    if (getSelection().anchorNode === element) placeCursor(readSteps().steps, passed);
  }

  element.addEventListener('keydown', (event) => {
    const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    const hasModifier = event.shiftKey || event.ctrlKey || event.altKey || event.metaKey;
    if (!direction || hasModifier || !hasCursor() || !hasBoxes()) return;

    event.preventDefault();
    const { steps, passed } = readSteps();
    if (!steps.length) return;
    placeCursor(steps, Math.min(steps.length, Math.max(0, passed + direction)));
  });

  // ---------- Editing ----------

  element.addEventListener('beforeinput', (event) => {
    // No line breaks, dropped text or bold.
    if (/^format|^insertFromDrop|^insertParagraph|^insertLineBreak/.test(event.inputType)) {
      event.preventDefault();
      return;
    }

    const isBackspace = event.inputType === 'deleteContentBackward';
    const isDelete = event.inputType === 'deleteContentForward';
    if ((!isBackspace && !isDelete) || !hasCursor() || !hasBoxes()) return;

    event.preventDefault();
    const { steps, passed } = readSteps();
    const step = steps[isBackspace ? passed - 1 : passed];
    if (!step) return;
    getSelection().setBaseAndExtent(...step.start, ...step.end);
    document.execCommand('delete');
  });

  element.addEventListener('input', (event) => {
    if (!element.value) element.textContent = ''; // browsers leave a line break behind
    else if (!event.isComposing) tidy();
  });

  // Editable elements have no change event of their own.
  let valueOnFocus = '';
  element.addEventListener('focus', () => {
    valueOnFocus = element.value;
  });
  element.addEventListener('blur', () => {
    if (element.value !== valueOnFocus) element.dispatchEvent(new Event('change'));
  });

  // ---------- Clipboard ----------

  element.addEventListener('paste', (event) => {
    event.preventDefault();
    const text = event.clipboardData
      .getData('text/plain')
      .replace(/\r\n?/g, '\n')
      .replace(/\n+$/, '')
      .replace(
        /[\x00-\x1f\x7f]/g,
        (character) => `\\x${character.charCodeAt(0).toString(16).padStart(2, '0')}`,
      );
    if (text) document.execCommand('insertText', false, text);
  });

  for (const type of ['copy', 'cut']) {
    element.addEventListener(type, (event) => {
      const selection = getSelection();
      if (!selection.rangeCount) return;
      event.preventDefault();

      const selected = selection.getRangeAt(0).cloneContents();
      for (const box of selected.querySelectorAll('i')) box.remove();
      event.clipboardData.setData(
        'text/plain',
        selected.textContent.replaceAll(CURSOR_SPOT, ''),
      );
      if (type === 'cut') document.execCommand('delete');
    });
  }
}
