/*  ============================================================
 *  Webzicon UI — social preview image
 *  ============================================================
 *  Renders docs/src/social-preview.svg to a PNG at the root.
 *
 *  This is NOT part of `npm run build`. It needs a browser, and
 *  the ordinary build must stay runnable without one; the PNG is
 *  committed instead and regenerated only when the artwork or the
 *  headline figures change:
 *
 *      npm run social
 *
 *  A PNG rather than the SVG because that is what actually works:
 *  X, Facebook, LinkedIn and Slack all ignore an SVG og:image, so
 *  pointing the tag at the vector would have looked correct in the
 *  markup and rendered nothing anywhere it mattered.
 *  ============================================================ */

import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const svgPath = path.join(root, 'docs', 'src', 'social-preview.svg');
const outPath = path.join(root, 'social-preview.png');

const svg = readFileSync(svgPath, 'utf8');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });

/* Loaded as a data URL so nothing has to be served, and with the margin
   removed so the SVG fills the frame exactly. */
await page.setContent(
  `<style>html,body{margin:0;padding:0;background:#111827}svg{display:block}</style>${svg}`,
  { waitUntil: 'load' },
);

const buffer = await page.screenshot({ type: 'png' });
writeFileSync(outPath, buffer);
await browser.close();

console.log(`social-preview.png written (${Math.round(buffer.length / 1024)} KB, 1200x630).`);
