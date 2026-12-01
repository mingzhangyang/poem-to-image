import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Keep this English fallback aligned with the pricing page's localized
// metadata. Do not embed package prices: the billing API is authoritative.
const title = 'Pricing – InkPoem';
const description = 'Create freely. A one-time credit purchase unlocks 12 months of Creator, with more private storage, sharing space and cloud templates.';
const canonical = 'https://inkpoem.com/pricing';

function replaceOne(html, pattern, replacement, label) {
  const matches = html.match(pattern);
  if (matches?.length !== 1) {
    throw new Error(`Expected exactly one ${label} in the built HTML shell`);
  }
  return html.replace(pattern, () => replacement);
}

export function renderPricingHtml(indexHtml) {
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
  return html;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const indexHtml = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  await writeFile(new URL('../dist/pricing.html', import.meta.url), renderPricingHtml(indexHtml), 'utf8');
}
