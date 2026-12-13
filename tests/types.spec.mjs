/*  The TypeScript declarations are current, compile, and catch
 *  misuse. No browser is involved, so this runs in one project only. */

import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { declarations, OPTION_SHAPES, optionKeysRead } from '../build/types.mjs';

const TSC = resolve('node_modules/typescript/bin/tsc');

function tsc(project) {
  try {
    /* Playwright sets FORCE_COLOR, which would switch tsc to its pretty
       format; the plain one is what the line numbers are read from */
    execFileSync(process.execPath, [TSC, '-p', project, '--pretty', 'false'], { encoding: 'utf8' });
    return '';
  } catch (e) {
    return (e.stdout || '') + (e.stderr || '');
  }
}

test.beforeEach(({ browserName }) => {
  test.skip(browserName !== 'chromium', 'compiles once; no browser needed');
});

test('webzicon-ui.d.ts is what the generator writes from the current script', () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  const fresh = declarations(readFileSync('webzicon-ui.js', 'utf8'), version);
  expect(readFileSync('webzicon-ui.d.ts', 'utf8')).toBe(fresh);
  expect(readFileSync('packages/webzicon-ui.d.ts', 'utf8')).toBe(fresh);
});

test('a strict TypeScript consumer compiles against the declarations', () => {
  expect(tsc('tests/fixtures/types/tsconfig.json')).toBe('');
});

test('the declarations reject misuse, one error per marked line', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wz-types-'));
  const config = join(dir, 'tsconfig.json');
  writeFileSync(config, JSON.stringify({
    compilerOptions: { target: 'es2022', lib: ['es2022', 'dom'], strict: true, noEmit: true, types: [] },
    files: [resolve('webzicon-ui.d.ts'), resolve('tests/fixtures/types/misuse.ts')],
  }));
  const out = tsc(config);
  const lines = readFileSync('tests/fixtures/types/misuse.ts', 'utf8').split('\n');
  const expected = lines.map((l, i) => (/\/\/ error/.test(l) ? i + 1 : 0)).filter(Boolean);
  const reported = [...out.matchAll(/misuse\.ts\((\d+),\d+\): error/g)].map((m) => Number(m[1]));
  expect([...new Set(reported)].sort((a, b) => a - b)).toEqual(expected);
});

test('each typed options shape lists exactly the options its function reads', () => {
  const src = readFileSync('webzicon-ui.js', 'utf8');
  for (const [target, [name, fields, helpers]] of Object.entries(OPTION_SHAPES)) {
    expect(Object.keys(fields).sort(), `${name} against ${target}()`).toEqual(optionKeysRead(src, target, helpers));
  }
});
