// Prints deck.html to a 16:9 PDF and saves a PNG of every slide for review.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const HERE = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Z]:)/, '$1');
const outPdf = process.argv[2] ?? path.join(HERE, 'deck.pdf');
fs.mkdirSync(path.join(HERE, 'preview'), { recursive: true });
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--allow-file-access-from-files'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
await page.goto(pathToFileURL(path.join(HERE, 'deck.html')).href, { waitUntil: 'load' });
await page.evaluateHandle('document.fonts.ready');
const n = await page.$$eval('.slide', (s) => s.length);
for (let k = 0; k < n; k++) {
  const el = (await page.$$('.slide'))[k];
  await el.screenshot({ path: path.join(HERE, 'preview', `s${k + 1}.png`) });
}
await page.pdf({ path: outPdf, width: '1280px', height: '720px', printBackground: true, preferCSSPageSize: true });
console.log('slides', n, 'pdf', outPdf, (fs.statSync(outPdf).size / 1e6).toFixed(1) + ' MB');
await browser.close();
