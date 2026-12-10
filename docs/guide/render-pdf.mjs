#!/usr/bin/env node
/**
 * Renders BankSphere-Guide.html to BankSphere-Guide.pdf with the Chromium that the frontend's Playwright uses.
 *   cd frontend && node ../docs/guide/render-pdf.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '..', '..', 'frontend', 'package.json'));
const { chromium } = require('@playwright/test');

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(path.join(here, 'BankSphere-Guide.html')).href, { waitUntil: 'networkidle' });
await page.pdf({
  path: path.join(here, 'BankSphere-Guide.pdf'),
  format: 'A4',
  printBackground: true,
  displayHeaderFooter: true,
  headerTemplate: '<span></span>',
  footerTemplate: '<div style="font-size:8pt;color:#777;width:100%;text-align:center">BankSphere easy guide · page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
  margin: { top: '16mm', bottom: '18mm', left: '15mm', right: '15mm' },
});
await browser.close();
console.log('wrote', path.join(here, 'BankSphere-Guide.pdf'));
