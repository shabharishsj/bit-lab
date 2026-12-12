// Works out what's in a file: a hex dump written as text, or just bytes.

import { parseDump } from './hexdump.js';

/** The file as text, or null if it isn't any. PowerShell's ">" writes UTF-16. */
function decodeText(bytes) {
  const isUtf16 = bytes[0] === 0xff && bytes[1] === 0xfe;
  const decoder = new TextDecoder(isUtf16 ? 'utf-16le' : 'utf-8', { fatal: true });
  try {
    // `stream` allows half a letter at the end, where a long file was cut off.
    const text = decoder.decode(bytes, { stream: true });
    return text.includes('\0') ? null : text;
  } catch {
    return null;
  }
}

/**
 * The text of a file that holds a hex dump, or null for any other file. Ordinary
 * writing can have a line or two that looks like hex, so most lines have to be
 * part of the dump.
 */
export function findDumpText(bytes) {
  const text = decodeText(bytes);
  if (text === null) return null;

  const { byteCount, skippedLines } = parseDump(text);
  const lineCount = text.split('\n').filter((line) => line.trim()).length;
  return byteCount > 1 && skippedLines.length * 2 < lineCount ? text : null;
}
