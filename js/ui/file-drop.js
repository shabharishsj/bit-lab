// Opening a file, with a button or by dropping one anywhere on the page.

import { byId, on } from './dom.js';

const isFileDrag = (event) => event.dataTransfer?.types.includes('Files');

/** `open` gets each file that's chosen or dropped. */
export function setUpFileDrop(open) {
  on('choose-file', 'click', () => byId('file-input').click());
  on('file-input', 'change', ({ target }) => {
    if (target.files.length) open(target.files[0]);
    target.value = ''; // so that choosing the same file again counts as a change
  });

  const highlight = (isOn) => byId('hex-dump').classList.toggle('drop-target', isOn);

  // Without preventDefault, the browser would leave the page to show the file.
  document.addEventListener('dragover', (event) => {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    highlight(true);
  });
  document.addEventListener('dragleave', (event) => {
    if (!event.relatedTarget) highlight(false); // it left the window
  });
  document.addEventListener('drop', (event) => {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    highlight(false);
    if (event.dataTransfer.files.length) open(event.dataTransfer.files[0]);
  });
}
