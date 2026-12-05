// Just enough of a test runner to need no packages.

const groups = [];

/** Add a group of tests. `define` gets a function that adds one test. */
export function describe(name, define) {
  const tests = [];
  groups.push({ name, tests });
  define((testName, run) => tests.push({ name: testName, run }));
}

const show = (value) =>
  JSON.stringify(value, (_, inner) => (typeof inner === 'bigint' ? `${inner}n` : inner));

/** Compare by contents, with BigInts allowed. */
export function equal(actual, expected, context = '') {
  const got = show(actual);
  const wanted = show(expected);
  if (got === wanted) return;
  throw new Error(`${context && `${context}\n`}expected ${wanted}\n     got ${got}`);
}

export function matches(text, pattern) {
  if (!pattern.test(text)) throw new Error(`expected ${show(text)} to match ${pattern}`);
}

/** Random numbers that are the same on every run, so a failure can be repeated. */
export function seededRandom(seed) {
  const modulus = 2 ** 31;
  let current = seed;
  return (limit) => {
    current = (current * 1103515245 + 12345) % modulus;
    return Math.floor((current / modulus) * limit);
  };
}

function reportTest(list, name, error) {
  const item = document.createElement('li');
  item.textContent = name;
  list.append(item);
  if (!error) return;

  item.className = 'failed';
  const details = document.createElement('pre');
  details.textContent = error.message;
  item.append(details);
}

export async function runTests() {
  let passed = 0;
  let failed = 0;

  for (const { name, tests } of groups) {
    const heading = document.createElement('h2');
    const list = document.createElement('ul');
    heading.textContent = name;
    document.getElementById('results').append(heading, list);

    for (const test of tests) {
      try {
        await test.run();
        passed++;
        reportTest(list, test.name);
      } catch (error) {
        failed++;
        reportTest(list, test.name, error);
        console.error(`${name}: ${test.name}`, error);
      }
    }
  }

  const summary = failed ? `${failed} failed, ${passed} passed` : `All ${passed} passed`;
  document.getElementById('summary').textContent = summary;
  document.title = `${summary} - Bit Lab tests`;
}
