import { chromium } from 'playwright-core';

export function renderDocument(source, prefix, escape) {
  const links = /https:\/\/[\w./-]+[\w/]|\/privacy\/(?:consent\/|cookies\/)?|«Услуги и цены»|\+7 \d{3} \d{3}-\d{2}-\d{2}/g;
  return source.trim().split(/\n+/).map(line => {
    const tag = line.startsWith('## ') ? 'h2' : 'p';
    const text = escape(line.replace(/^## /, '').replaceAll('`', '')).replace(links, label => {
      if (label.startsWith('https://')) return `<a href="${label}" target="_blank" rel="noopener noreferrer">${label}</a>`;
      if (label.startsWith('+')) return `<a href="tel:${label.replace(/[^+\d]/g, '')}">${label}</a>`;
      const path = label.startsWith('/') ? label.slice(1) : 'uslugi/';
      return `<a href="${prefix + path}">${label}</a>`;
    });
    return `<${tag}>${text}</${tag}>`;
  }).join('\n');
}

export async function exportPdf(article, path, base) {
  const browser = await chromium.launch(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  try {
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><html lang="ru"><head><meta charset="utf-8">
      <base href="${base}"><style>
      body{font:12pt/1.5 Arial,sans-serif;color:#30251d;overflow-wrap:anywhere}
      h1,h2{font-family:Georgia,serif;break-after:avoid;line-height:1.12}
      h2{font-size:16pt}a{color:inherit}.button{display:none}
      </style></head><body>${article}</body></html>`);
    await page.pdf({
      path, format: 'A4', displayHeaderFooter: true, headerTemplate: '<span></span>',
      footerTemplate: '<div style="font:10px Arial;width:100%;text-align:center">ELENIUM · <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
      margin: { top: '18mm', bottom: '20mm', left: '20mm', right: '20mm' },
    });
  } finally {
    await browser.close();
  }
}
