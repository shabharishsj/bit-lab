// The editable text of a dump.
//
// A text box can't colour part of its text, so each one lies exactly on top of a
// coloured copy of itself. Its own letters are transparent, and the copy is what
// shows. There's one box for each run of bytes with an offset of its own.

import {
  parseEditableText,
  replaceHiddenBytes,
  splitRuns,
  toEditableText,
} from '../lib/dump-text.js';
import { byId, escapeHtml, findAll, formatHex, on, plural } from './dom.js';

// The most that can be edited. Drawing every letter of a long dump would be slow.
export const MAX_TEXT_BYTES = 8192;

// Copying between these boxes keeps the bytes behind the dots.
const CLIPBOARD_TYPE = 'application/x-bit-lab';

// Without this, a newline at the very end wouldn't make the copy any taller.
const LAST_LINE = '\u200b';

// Each part is { offset, bytes, originalLength }. While someone types in it, it
// also has `readable`, the bytes they typed as characters.
let parts = [];
let latestParts = []; // what the input holds now, for when typing ends
let wordBytes = 4;
let isReadOnly = false;

export const getEditorParts = () => parts;

const withLength = (segments) =>
  segments.map(({ offset, bytes }) => ({ offset, bytes, originalLength: bytes.length }));

// ---------- Drawing ----------

/** `position` is where these bytes start, counting from the top of the table. */
function coloredCopy({ bytes, readable }, position) {
  const html = splitRuns(bytes, wordBytes, readable).map(({ start, end, isText, text }) => {
    const tag = isText ? 'span' : 'i';
    const range = `data-start="${position + start}" data-end="${position + end}"`;
    return `<${tag} ${range}>${escapeHtml(text)}</${tag}>`;
  });
  return html.join('') + LAST_LINE;
}

function partHtml(part, index, position) {
  const hasSeveral = parts.length > 1;
  const offset = `0x${formatHex(part.offset)}`;
  const heading = hasSeveral ? `<p>From offset ${offset}</p>` : '';
  const label = `Dump as text${hasSeveral ? ` from offset ${offset}` : ''}`;

  // Spaces and line breaks show here, so there are none between the tags.
  return (
    heading +
    '<div class="text-editor">' +
    `<div aria-hidden="true">${coloredCopy(part, position)}</div>` +
    `<textarea data-part="${index}" rows="1" spellcheck="false" autocomplete="off"` +
    ` autocapitalize="off" autocorrect="off" aria-label="${label}"` +
    `${isReadOnly ? ' readonly' : ''}></textarea>` +
    '</div>'
  );
}

function drawEditor() {
  let position = 0;
  byId('dump-text').innerHTML = parts
    .map((part, index) => {
      const html = partHtml(part, index, position);
      position += part.bytes.length;
      return html;
    })
    .join('');

  for (const box of findAll('#dump-text textarea')) {
    box.value = toEditableText(parts[box.dataset.part].bytes);
  }
  byId('dump-text-message').textContent = isReadOnly
    ? "Only the first 8 KB is shown here, and it can't be edited. Copy text gives all of it."
    : '';
}

/** Show new contents. */
export function showInEditor(segments, options) {
  ({ wordBytes, isReadOnly } = options);
  parts = latestParts = withLength(segments);
  drawEditor();
}

/** Update only the coloured copies, and leave the boxes to the person typing. */
export function recolorEditor(segments, newWordBytes) {
  wordBytes = newWordBytes;
  latestParts = withLength(segments);

  let position = 0;
  for (const editor of findAll('#dump-text .text-editor')) {
    const part = parts[editor.lastChild.dataset.part];
    editor.firstChild.innerHTML = coloredCopy(part, position);
    position += part.bytes.length;
  }
}

// ---------- Typing ----------

/** What's wrong with some typed text, or '' if it can be used. */
function findProblem(edited, index) {
  const unchanged = "The hex hasn't changed.";
  if (!edited) return `Use English letters, digits, spaces and symbols. ${unchanged}`;

  // Text can grow until it meets the next part, unless they already overlapped.
  const part = parts[index];
  const next = parts[index + 1];
  const hadRoom = next && next.offset >= part.offset + BigInt(part.originalLength);
  if (hadRoom && part.offset + BigInt(edited.bytes.length) > next.offset) {
    const room = plural(Number(next.offset - part.offset), 'byte');
    return `Only ${room} fit before offset 0x${formatHex(next.offset)}. ${unchanged}`;
  }

  const otherBytes = parts.reduce(
    (total, other) => total + (other === part ? 0 : other.bytes.length),
    0,
  );
  if (otherBytes + edited.bytes.length > MAX_TEXT_BYTES) return `Only 8 KB fits here. ${unchanged}`;
  return '';
}

/**
 * `onEdit` gets the parts and the word size after every usable change.
 * `hasEdits` says whether there are edits that could be undone.
 */
export function setUpEditor({ onEdit, hasEdits }) {
  on('dump-text', 'input', ({ target: box }) => {
    const index = Number(box.dataset.part);
    const edited = parseEditableText(box.value);
    const problem = findProblem(edited, index);

    box.setAttribute('aria-invalid', Boolean(problem));
    byId('dump-text-message').textContent = problem;
    if (problem) {
      const copy = box.previousSibling;
      copy.textContent = replaceHiddenBytes(box.value, '·') + LAST_LINE;
      return;
    }
    Object.assign(parts[index], edited);
    onEdit(parts, wordBytes);
  });

  // Tidy up once the person leaves the text, not while they're typing in it.
  on('dump-text', 'focusout', () =>
    setTimeout(() => {
      const hasProblem = byId('dump-text-message').textContent !== '';
      const isInside = byId('dump-text').contains(document.activeElement);
      if (isInside || (!hasEdits() && !hasProblem)) return;
      parts = latestParts;
      drawEditor();
    }),
  );

  for (const type of ['copy', 'cut']) {
    on('dump-text', type, (event) => {
      const box = event.target;
      const selected = box.value.slice(box.selectionStart, box.selectionEnd);
      if (!selected) return;
      event.preventDefault();
      event.clipboardData.setData('text/plain', replaceHiddenBytes(selected, '.'));
      event.clipboardData.setData(CLIPBOARD_TYPE, selected);
      if (type === 'cut' && !box.readOnly) document.execCommand('delete');
    });
  }
  on('dump-text', 'paste', (event) => {
    const text = event.clipboardData.getData(CLIPBOARD_TYPE);
    if (!text || event.target.readOnly) return;
    event.preventDefault();
    document.execCommand('insertText', false, text);
  });
}
