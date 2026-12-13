/*  File access for the build scripts, with one difference from node:fs:
 *  text is read and written with LF line endings whatever the checkout has.
 *
 *  The generated files are committed and CI fails when a fresh build differs
 *  from them. A Windows working tree can hold CRLF sources (git's autocrlf, or
 *  an editor), and a build that reads them produced output that differed from
 *  the Linux build in CI: a sample's leading line break was kept, for one.
 *  Normalizing here makes the build's output the same on every platform.
 *  Binary reads and writes (no encoding, or a Buffer) pass through untouched. */

import * as fs from 'node:fs';

export * from 'node:fs';

const lf = (text) => text.replace(/\r\n?/g, '\n');

export function readFileSync(file, options) {
  const data = fs.readFileSync(file, options);
  return typeof data === 'string' ? lf(data) : data;
}

export function writeFileSync(file, data, options) {
  return fs.writeFileSync(file, typeof data === 'string' ? lf(data) : data, options);
}
