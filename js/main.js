import { readLinkHash } from './lib/links.js';
import { loadSettings, onNumberChange, updateNumber } from './state.js';
import { setUpBits } from './ui/bits.js';
import { setUpCalculator } from './ui/calculator.js';
import { HINT, setUpConverter, showMessage } from './ui/converter.js';
import { byId, resizeFields } from './ui/dom.js';
import { setUpHeaderArt } from './ui/header-art.js';
import { setUpHexDump } from './ui/hexdump.js';
import { setUpOperations } from './ui/operations.js';
import { setUpPaste } from './ui/paste.js';
import { setUpReadings } from './ui/readings.js';
import { setUpRecent } from './ui/recent.js';
import { setUpTheme } from './ui/theme.js';

const hadNumber = loadSettings();

/** Take the number from a shared link. The address is tidied so a refresh keeps later changes. */
function openLink() {
  const number = readLinkHash(location.hash);
  if (!number) return;
  history.replaceState(null, '', location.pathname + location.search);
  updateNumber({ ...number, chosenWidth: number.width });
  showMessage('Opened from a link.');
}

setUpTheme();
setUpConverter();
setUpReadings();
setUpBits();
setUpHeaderArt();
setUpCalculator();
setUpOperations();
setUpHexDump();
setUpRecent();
setUpPaste();

// Fields grow with their text, so measure again whenever the text, the space or
// the font changes.
onNumberChange(resizeFields);
new ResizeObserver(resizeFields).observe(byId('converter'));
document.fonts.ready.then(resizeFields);
document.fonts.addEventListener('loadingdone', resizeFields);

updateNumber({}); // draw everything for the first time
showMessage(hadNumber ? HINT : `${HINT} The starting values are samples.`);

openLink();
addEventListener('hashchange', openLink); // a link pasted into a page that's already open
