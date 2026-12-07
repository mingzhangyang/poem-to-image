import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Keep this English fallback aligned with the pricing page's localized
// metadata. Do not embed package prices: the billing API is authoritative.
const title = 'Pricing – InkPoem';
const description = 'Create freely. A one-time purchase unlocks 12 months of InkPoem Creator: private cloud storage, editable cloud projects, public sharing and cloud templates. AI background credits are included.';
const canonical = 'https://inkpoem.com/pricing';

function replaceOne(html, pattern, replacement, label) {
  const matches = html.match(pattern);
  if (matches?.length !== 1) {
    throw new Error(`Expected exactly one ${label} in the built HTML shell`);
  }
  return html.replace(pattern, () => replacement);
}

function renderRouteHtml(indexHtml, { title, description, canonical, robots }) {
  let html = replaceOne(indexHtml, /<title>[^<]*<\/title>/g, `<title>${title}</title>`, 'title');
  html = replaceOne(html, /<link rel="canonical" href="[^"]*"\s*\/?>/g,
    `<link rel="canonical" href="${canonical}" />`, 'canonical link');
  for (const [attribute, name, value] of [
    ['name', 'description', description],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:url', canonical],
    ['name', 'twitter:title', title],
    ['name', 'twitter:description', description],
  ]) {
    const pattern = new RegExp(`<meta ${attribute}="${name}" content="[^"]*"\\s*\\/?>`, 'g');
    html = replaceOne(html, pattern, `<meta ${attribute}="${name}" content="${value}" />`, name);
  }
  if (robots) html = replaceOne(html, /<meta name="robots" content="[^"]*"\s*\/?>/g,
    `<meta name="robots" content="${robots}" />`, 'robots');
  return html;
}

export function renderPricingHtml(indexHtml) {
  return renderRouteHtml(indexHtml, { title, description, canonical });
}

export function renderLegalHtml(indexHtml, kind) {
  if (kind !== 'privacy' && kind !== 'terms') throw new Error('Unknown legal route');
  return renderRouteHtml(indexHtml, {
    title: kind === 'privacy' ? 'Privacy Policy – InkPoem' : 'Terms of Service – InkPoem',
    description: kind === 'privacy'
      ? 'How InkPoem handles account data, private projects, public shares, payments and AI.'
      : 'Proposed terms for free creation, Creator benefits, credits and sharing.',
    canonical: 'https://inkpoem.com/' + kind,
    // Direct public access for review, but no indexing of proposed terms.
    robots: kind === 'terms' ? 'noindex, follow' : 'index, follow',
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const indexHtml = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  await writeFile(new URL('../dist/pricing.html', import.meta.url), renderPricingHtml(indexHtml), 'utf8');
  for (const kind of ['privacy', 'terms']) {
    await writeFile(new URL('../dist/' + kind + '.html', import.meta.url), renderLegalHtml(indexHtml, kind), 'utf8');
  }
}
