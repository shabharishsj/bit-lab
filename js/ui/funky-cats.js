// The eight cats in the Funky header. Each one is a button that holds two
// drawings, awake and asleep, and CSS shows one of them.
//
// They're flat shapes, like the cat in Light and Night. Each drawing is 56 wide
// and stands on y = 60.

// `shade` tells one part from another, such as a sleeping cat's body from its head.
const GINGER = { fur: '#ff9d57', shade: '#ef8238' }; // the cat in Light and Night
const CREAM = { fur: '#fff7ea', shade: '#f0dcc0' };
const PLUM = { fur: '#8a63e6', shade: '#7048cf' };
const MINT = { fur: '#4fc9ac', shade: '#34ad90' };

// ---------- What makes each cat different ----------

// Markings are on the head, so they show when a cat is asleep too.
const stripes = `
  <path d="M28 10v6M22.5 11l1 4.5M33.5 11l-1 4.5" fill="none" stroke="${GINGER.shade}"
    stroke-width="2.4" stroke-linecap="round"/>`;
const eyePatch = `<ellipse cx="35" cy="23" rx="7.5" ry="8" fill="${CREAM.shade}"/>`;
const flower = `
  <g fill="#ff6fae">
    <circle cx="43" cy="7.5" r="3"/>
    <circle cx="46.5" cy="11" r="3"/>
    <circle cx="43" cy="14.5" r="3"/>
    <circle cx="39.5" cy="11" r="3"/>
  </g>
  <circle cx="43" cy="11" r="2.2" fill="#ffd02e"/>`;

// The rest is only for cats that are awake.
const openEye = (x) => `<ellipse class="ink" cx="${x}" cy="24" rx="2.2" ry="3"/>`;
const openEyes = openEye(21) + openEye(35);
const wink = `${openEye(21)}<path class="line" d="M31.5 25q3.5-3.5 7 0"/>`;
const glasses = `
  ${openEyes}
  <g class="line">
    <circle cx="21" cy="23.5" r="5.4"/>
    <circle cx="35" cy="23.5" r="5.4"/>
    <path d="M26.4 23.5h3.2"/>
  </g>`;
const tongue = '<path d="M25.8 32.5h4.4v2.5a2.2 2.2 0 0 1-4.4 0z" fill="#ff6fae"/>';
const bowTie = '<path d="M28 44l-7-4v8zM28 44l7-4v8z" fill="#ff6fae"/>';
const raisedPaw = `<path class="limb" d="M15 50Q5 46 5 35" stroke="${GINGER.fur}"/>`;

/**
 * Highest bit first. The middle four stand in front of the yellow sun, where
 * ginger and cream would be hard to see.
 */
const CATS = [
  { ...GINGER, marking: stripes },
  { ...CREAM, marking: eyePatch },
  { ...PLUM, eyes: glasses },
  { ...MINT, eyes: wink },
  { ...PLUM, extra: tongue },
  { ...MINT, extra: bowTie },
  { ...CREAM, marking: flower },
  { ...GINGER, marking: stripes, extra: raisedPaw },
];

// ---------- Drawing a cat ----------

const awakeSvg = ({ fur, shade, marking = '', eyes = openEyes, extra = '' }) => `
  <g class="awake">
    <path class="limb" d="M40 56q12-1 8-16" stroke="${shade}"/>
    <path fill="${fur}" d="M13 60c-1-14 5-22 15-22s16 8 15 22z"/>
    <path fill="${fur}" d="M11 24L10 4l11 7q7-2 14 0l11-7-1 20c0 11-7 17-17 17s-17-6-17-17z"/>
    ${marking}${eyes}${extra}
    <path class="line" d="M24.5 31q1.8 2 3.5 0 1.7 2 3.5 0"/>
  </g>`;

const asleepSvg = ({ fur, shade, marking = '' }) => `
  <g class="asleep">
    <path fill="${shade}" d="M7 60c-2-17 9-26 24-26 14 0 23 10 21 26z"/>
    <path class="limb" d="M49 56q-10 2-20 0" stroke="${fur}"/>
    <path fill="${fur}" d="M6 45L5 31l8 5h9l8-5-1 14c0 9-5 13-11.5 13S6 54 6 45z"/>
    <g transform="translate(-1.8 28.5) scale(.69)">${marking}</g>
    <path class="line" d="M10.5 46q2.5 2.5 5 0M19.5 46q2.5 2.5 5 0"/>
  </g>`;

const catButton = (cat, index) => {
  const bit = CATS.length - 1 - index;
  return `
    <button data-cat="${bit}" aria-label="Bit ${bit}"
      title="Bit ${bit}. Awake is 1, asleep is 0.">
      <svg viewBox="0 0 56 60" aria-hidden="true">${awakeSvg(cat)}${asleepSvg(cat)}</svg>
    </button>`;
};

export const catsHtml = () => CATS.map(catButton).join('');
