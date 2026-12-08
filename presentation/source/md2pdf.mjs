// Renders a markdown file to an A4 PDF in the deck's colours: node md2pdf.mjs <in.md> <out.pdf>
import puppeteer from 'puppeteer-core';
import { marked } from 'marked';
import fs from 'node:fs';

const [, , src, out] = process.argv;
const body = marked.parse(fs.readFileSync(src, 'utf8'));
const html = `<!DOCTYPE html><html lang="hu"><head><meta charset="utf-8"><style>
@page{size:A4;margin:18mm 17mm 18mm 17mm}
body{font-family:'Segoe UI',sans-serif;font-size:10.5pt;line-height:1.5;color:#14263d;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1{font-family:Bahnschrift,'Segoe UI',sans-serif;font-weight:600;font-size:24pt;color:#0b1d33;margin:0 0 4mm;padding-bottom:3mm;border-bottom:3px solid #8fd3ff}
h1::before{content:"TURNIN' GREEN · 0xd15ea5ed · 8. OSZTÁLY";display:block;font-family:Consolas,monospace;font-size:8pt;letter-spacing:.2em;color:#3f7fb5;font-weight:400;margin-bottom:2mm}
h2{font-family:Bahnschrift,'Segoe UI',sans-serif;font-weight:600;font-size:15pt;color:#0b1d33;margin:8mm 0 3mm;padding:2.2mm 4mm;background:#0b1d33;color:#e8f1fb;border-left:5px solid #7cf29c;break-after:avoid}
h2 + *{break-before:avoid}
p{margin:0 0 2.5mm}
ul,ol{margin:0 0 3mm;padding-left:6mm}
li{margin:0 0 1.2mm}
strong{color:#0b1d33}
em{color:#5a7391}
code{font-family:Consolas,monospace;font-size:9.5pt;background:#eaf4fc;border:1px solid #c5def3;padding:.2mm 1.2mm;border-radius:2px;color:#174a77}
table{border-collapse:collapse;width:100%;margin:1mm 0 4mm;font-size:9.8pt;break-inside:avoid}
th{background:#173352;color:#e8f1fb;font-weight:600;text-align:left;padding:1.8mm 2.5mm}
td{padding:1.6mm 2.5mm;border-bottom:1px solid #d3e2ef}
tr:nth-child(even) td{background:#f4f9fd}
blockquote{margin:2mm 0 4mm;padding:3mm 5mm;border-left:4px solid #7cf29c;background:#eefbf2;font-family:Bahnschrift,'Segoe UI',sans-serif;font-size:13pt;color:#0b1d33}
blockquote p{margin:0}
</style></head><body>${body}</body></html>`;

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'load' });
if (process.env.SHOT) { await page.setViewport({ width: 794, height: 1123 }); await page.screenshot({ path: process.env.SHOT, fullPage: true }); }
await page.pdf({ path: out, preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true,
  headerTemplate: '<span></span>',
  footerTemplate: '<div style="width:100%;font-family:Consolas,monospace;font-size:8px;color:#7d95b0;text-align:center;letter-spacing:.15em"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' });
await browser.close();
console.log('ok', out);

