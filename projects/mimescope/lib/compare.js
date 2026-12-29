/**
 * mimescope — extension vs. real-type comparison.
 */

/**
 * Extensions that name the same format.
 * @type {Map<string, string[]>}
 */
const ALIASES = new Map([
  ['jpg', ['jpg', 'jpeg']],
  ['jpeg', ['jpg', 'jpeg']],
  ['tif', ['tif', 'tiff']],
  ['tiff', ['tif', 'tiff']],
  ['htm', ['htm', 'html']],
  ['html', ['htm', 'html']],
  ['mpg', ['mpg', 'mpeg']],
  ['mpeg', ['mpg', 'mpeg']],
  ['yml', ['yml', 'yaml']],
  ['yaml', ['yml', 'yaml']],
  ['gz', ['gz', 'gzip']],
  ['gzip', ['gz', 'gzip']],
]);

/** Lowercase last extension of a path, or null for none/dotfiles. */
export function extensionOf(filePath) {
  const base = filePath.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return null;
  return base.slice(dot + 1).toLowerCase();
}

/**
 * Compare the detected real type against the file's declared extension.
 * Files without an extension (or with an unknown one) cannot disagree with
 * anything, so they never mismatch.
 *
 * @param {string|null} detectedExt  extension of the detected type (e.g. 'exe')
 * @param {string} filePath
 * @returns {{actual: string|null, mismatch: boolean}}
 */
export function compareExt(detectedExt, filePath) {
  const actual = extensionOf(filePath);
  if (!actual) return { actual: null, mismatch: false };
  // A file we cannot identify (detected === null) never mismatches.
  if (detectedExt === null) return { actual, mismatch: false };
  if (detectedExt === actual) return { actual, mismatch: false };
  if ((ALIASES.get(actual) || [actual]).includes(detectedExt)) {
    return { actual, mismatch: false };
  }
  return { actual, mismatch: true };
}
