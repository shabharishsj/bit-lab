// Pointing at a word lights up the same bytes in the text, and the other way round.

import { byId, findAll, on } from './dom.js';

const LINKED = '#word-table [data-start], #dump-text [data-start]';

/** Highlight everything that shares bytes with `source`, or nothing if it's null. */
function highlight(source) {
  for (const element of findAll(LINKED)) {
    const overlaps =
      source !== null &&
      Number(element.dataset.start) < Number(source.dataset.end) &&
      Number(element.dataset.end) > Number(source.dataset.start);
    element.classList.toggle('highlighted', overlaps);
  }
}

/** Scroll a box, and only that box, until its highlighted part shows. */
function revealHighlight(boxId) {
  const box = byId(boxId);
  const target = box.querySelector('.highlighted');
  if (!target) return;

  const inner = target.getBoundingClientRect();
  const outer = box.getBoundingClientRect();
  if (inner.top < outer.top || inner.bottom > outer.bottom) {
    box.scrollTop += inner.top - outer.top - outer.height / 3;
  }
  if (inner.left < outer.left || inner.right > outer.right) {
    box.scrollLeft += inner.left - outer.left - outer.width / 3;
  }
}

/** Go back to the word that has focus, or else the one that was loaded. */
function resetHighlight() {
  highlight(
    document.activeElement.closest('#word-table [data-start]') ??
      document.querySelector('#word-table [aria-pressed=true]'),
  );
}

/** The piece of text under the pointer. The text box covers it, so look through. */
const textUnderPointer = (event) =>
  event.target.closest('[data-start]') ??
  document
    .elementsFromPoint(event.clientX, event.clientY)
    .find((element) => element.matches('#dump-text [data-start]')) ??
  null;

export function connectHighlighting() {
  on('word-table', 'pointerover', (event) => {
    const word = event.target.closest('[data-start]');
    if (!word) return;
    highlight(word);
    revealHighlight('dump-text');
  });
  on('word-table', 'focusin', (event) => {
    highlight(event.target.closest('[data-start]'));
    revealHighlight('dump-text');
  });
  on('word-table', 'focusout', () => setTimeout(resetHighlight));

  for (const type of ['pointerover', 'pointermove']) {
    on('dump-text', type, (event) => {
      const text = textUnderPointer(event);
      if (text && !text.classList.contains('highlighted')) highlight(text);
    });
  }
  on('dump-text', 'click', (event) => {
    const text = textUnderPointer(event);
    if (!text) return;
    highlight(text);
    revealHighlight('word-table');
  });

  on('word-table', 'pointerleave', resetHighlight);
  on('dump-text', 'pointerleave', resetHighlight);
}
