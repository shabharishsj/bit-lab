# Adding to Bit Lab

How the code fits together, and what to keep in mind when you change it. The [README](README.md) explains how to run the page and the tests.

## The two halves

**`js/lib/` does the work.** It reads and writes numbers, addresses, sizes and dumps, and does the maths. It never touches the page, so every function there can be tested by calling it with plain values.

**`js/ui/` connects that work to the page.** Each file looks after one part of it, such as `converter.js` for the Convert card or `hexdump.js` for the Hex dump card. Files in `ui/` should stay thin: read the fields, call something in `lib/`, show the result.

If you're writing a parser or a calculation in a `ui/` file, it probably belongs in `lib/`.

## The number everyone shares

The number in the converter lives in `state.js`, along with its width and the display options.

- To change it, call `updateNumber({ value, width })`. Pass the id of the field being typed in as the second argument, so that field is left alone while the others update, and so typing counts as one step for Undo.
- To react to changes, register with `onNumberChange(listener)`. Every card that shows the number does this; none of them call each other to redraw.
- Options such as uppercase hex go through `setOption`, and cards that format hex listen with `onFormatChange`.

The other tools (Calculate, Bit operations and Hex dump) keep their own values. They save them with `savePanel` and `loadPanel`, which last until the tab closes.

The Hex dump card is the largest, so it's split up. `hexdump.js` reads the input or file and hands the bytes to `word-table.js` (the table) and `dump-text-editor.js` (the editable text). A dump can be megabytes long, so don't draw or loop over more of it than is on screen.

## Adding a feature

1. **Write the logic in `lib/`**, as functions that take values and return values. Use BigInt for anything that can be wider than 53 bits.
2. **Test it in `tests/`.** Add a `*.test.js` file, or a test to an existing one, and import new files in `tests/run.js`. Where you can, check against something independent, such as JavaScript's own maths or a slow but obvious version, not just a few examples.
3. **Add the markup to `index.html`.** Give every field a `<label>`, and give buttons an `aria-label` when their text alone ("Copy") doesn't say what they do.
4. **Connect it in `ui/`.** A new card gets its own file with a `setUp...()` function, called from `main.js`.
5. **Style it in `panels.css`.** Use the colour variables, such as `--ink`, `--field` and `--accent`, never fixed colours, so it works in every theme.
6. **Add a test in `tests/page.test.js`** that uses the feature the way a person would.

Some common changes have a shortcut:

- **Another way to read the number** (like Size or IPv4): add an entry to `READINGS` in `js/ui/readings.js`, plus its field, note and Copy button in `index.html`. The comment at the top of that file explains the fields.
- **Another bit operation:** add an entry to `OPERATIONS` in `js/lib/operations.js` and a button with `data-operation`. Add its slow version to `tests/operations.test.js`, which checks that every operation has one.
- **Another hex dump format:** add an example to `tests/dump-examples.js` first and watch it fail. Most formats then need one line in `REWRITES` in `js/lib/dump-lines.js`, which turns each line into "offset: values". A format that doesn't work line by line, such as a firmware file, gets a reader in `js/lib/dump-formats.js`. Run all the tests afterwards: formats look alike, and a rule for one can easily break another.
- **Something new in shared links:** add it to both functions in `js/lib/links.js`. Links people have already shared have to keep working, so never rename what's there.

## Rules that keep things working

- **Themes change colours and pictures, never sizes or fonts.** Anything that affects layout goes in `base.css` or `panels.css`, never in `themes.css`. A test checks that nothing moves when the theme changes.
- **Nothing is lost silently.** If a value is cut to fit a width, or a line of a dump is skipped, the page says so.
- **What's shown is what's copied**, unless the difference is the point, as with Size copying exact bytes.
- **Text the person types is never run as HTML.** Build markup with `escapeHtml` around anything that came from them.

## Style

- Name things for what they are: `parseSize`, not `ps`. Names are allowed to be long.
- Comments explain why something is done, not what the next line does.
- Keep lines under 100 characters, and files small enough to read in one sitting. Split a file when it starts doing two jobs.
- Write messages on the page in plain, short sentences that say what to do, such as "Use up to 32 hex digits here."
