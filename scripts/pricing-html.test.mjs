import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { renderPricingHtml, renderLegalHtml } from './build-pricing-html.mjs';

const index = await readFile(new URL('../index.html', import.meta.url), 'utf8');

test('pricing HTML identifies the page before JavaScript without changing the SPA entry', () => {
  const builtShell = index.replace('/src/main.tsx', '/assets/index-abc123.js')
    .replace('</head>', '<link rel="stylesheet" href="/assets/index-def456.css">\n</head>');
  const html = renderPricingHtml(builtShell);
  assert.match(html, /<title>Pricing – InkPoem<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/inkpoem\.com\/pricing"/);
  assert.match(html, /<meta property="og:url" content="https:\/\/inkpoem\.com\/pricing"/);
  for (const attribute of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
    assert.ok(html.includes(`<meta ${attribute} content="Create freely. A one-time purchase unlocks 12 months of InkPoem Creator: private cloud storage, editable cloud projects, public sharing and cloud templates. AI background credits are included."`));
  }
  for (const attribute of ['property="og:title"', 'name="twitter:title"']) {
    assert.ok(html.includes(`<meta ${attribute} content="Pricing – InkPoem"`));
  }
  assert.doesNotMatch(html, /(?:rel="canonical" href|property="og:url" content)="https:\/\/inkpoem\.com\/"/);
  assert.match(html, /<script type="module" src="\/assets\/index-abc123\.js"><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="\/assets\/index-def456\.css">/);
  assert.match(html, /<div id="root"><\/div>/);
  assert.match(builtShell, /<link rel="canonical" href="https:\/\/inkpoem\.com\/"/);
});

test('missing or duplicate route metadata fails the build rather than publishing a conflicting document', () => {
  const canonical = '<link rel="canonical" href="https://inkpoem.com/" />';
  assert.throws(() => renderPricingHtml(index.replace(canonical, '')), /canonical link/);
  assert.throws(() => renderPricingHtml(index.replace(canonical, `${canonical}${canonical}`)), /canonical link/);
  assert.throws(() => renderPricingHtml(index.replace('name="twitter:title"', 'name="other"')), /twitter:title/);
});

test('legal route shells identify the correct public page and proposed terms are noindex', () => {
  for (const [kind, title, robots] of [['privacy', 'Privacy Policy', 'index, follow'], ['terms', 'Terms of Service', 'noindex, follow']]) {
    const html = renderLegalHtml(index, kind);
    assert.ok(html.includes('<title>' + title + ' – InkPoem</title>'));
    assert.ok(html.includes('href="https://inkpoem.com/' + kind + '"'));
    assert.ok(html.includes('name="robots" content="' + robots + '"'));
    assert.ok(html.includes('<div id="root"></div>'));
    assert.doesNotMatch(html, /(?:rel="canonical" href|property="og:url" content)="https:\/\/inkpoem\.com\/"/);
  }
  assert.throws(() => renderLegalHtml(index, 'other'), /Unknown legal route/);
});
