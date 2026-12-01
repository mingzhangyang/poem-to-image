import assert from 'node:assert/strict';
import { createTestHarness } from 'wrangler';

// Exercise the actual Wrangler asset router using the built assets, not the
// Vite dev SPA fallback or a browser after React has changed the document head.
const server = createTestHarness({ workers: [{ configPath: './wrangler.jsonc' }] });
try {
  const { url } = await server.listen();
  const get = path => fetch(new URL(path, url), { redirect: 'manual' });
  const pricing = await get('/pricing');
  assert.equal(pricing.status, 200);
  assert.match(pricing.headers.get('content-type') ?? '', /text\/html/);
  const html = await pricing.text();
  assert.match(html, /<title>Pricing – InkPoem<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/inkpoem\.com\/pricing"/);
  assert.match(html, /<meta property="og:url" content="https:\/\/inkpoem\.com\/pricing"/);
  for (const attribute of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
    assert.ok(html.includes(`<meta ${attribute} content="Create freely. A one-time credit purchase unlocks 12 months of Creator, with more private storage, sharing space and cloud templates."`));
  }
  for (const attribute of ['property="og:title"', 'name="twitter:title"']) {
    assert.ok(html.includes(`<meta ${attribute} content="Pricing – InkPoem"`));
  }
  assert.doesNotMatch(html, /(?:rel="canonical" href|property="og:url" content)="https:\/\/inkpoem\.com\/"/);

  const home = await get('/');
  assert.equal(home.status, 200);
  const homeHtml = await home.text();
  assert.match(homeHtml, /<link rel="canonical" href="https:\/\/inkpoem\.com\/"/);
  assert.doesNotMatch(homeHtml, /<title>Pricing – InkPoem<\/title>/);
  const entry = homeHtml.match(/<script\b[^>]*\bsrc="(\/assets\/[^"\s]+\.js)"/);
  assert.ok(entry, 'built homepage must reference a hashed entry script');
  assert.ok(html.includes(`src="${entry[1]}"`), 'pricing must use the same SPA entry');
  const script = await get(entry[1]);
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type') ?? '', /javascript/);
  await script.arrayBuffer();

  for (const path of ['/pricing.html', '/pricing/']) {
    const response = await get(path);
    assert.ok([301, 302, 307, 308].includes(response.status), `${path} must redirect to /pricing`);
    assert.equal(new URL(response.headers.get('location'), url).pathname, '/pricing');
    await response.arrayBuffer();
  }
  console.log('Pricing raw HTML, homepage entry and canonical redirects verified.');
} finally {
  await server.close();
}
