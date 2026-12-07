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
    assert.ok(html.includes(`<meta ${attribute} content="Create freely. A one-time purchase unlocks 12 months of InkPoem Creator: private cloud storage, editable cloud projects, public sharing and cloud templates. AI background credits are included."`));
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
  for (const [kind, title, robots] of [['privacy', 'Privacy Policy', 'index, follow'], ['terms', 'Terms of Service', 'noindex, follow']]) {
    const response = await get('/' + kind);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /text\/html/);
    const shell = await response.text();
    assert.ok(shell.includes('<title>' + title + ' – InkPoem</title>'));
    assert.ok(shell.includes('href="https://inkpoem.com/' + kind + '"'));
    assert.ok(shell.includes('name="robots" content="' + robots + '"'));
    assert.ok(shell.includes('src="' + entry[1] + '"'));
    for (const alias of ['/' + kind + '.html', '/' + kind + '/']) {
      const redirect = await get(alias);
      assert.ok([301, 302, 307, 308].includes(redirect.status), alias + ' must redirect to canonical legal route');
      assert.equal(new URL(redirect.headers.get('location'), url).pathname, '/' + kind);
      await redirect.arrayBuffer();
    }
  }
  console.log('Pricing and legal raw HTML, homepage entry and canonical redirects verified.');
} finally {
  await server.close();
}
