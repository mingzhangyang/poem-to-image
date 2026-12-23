// Copies the stroke data of the "hanzi" package (github.com/mingzhangyang/hanzi)
// into public/hanzi-data/, where 手写 mode fetches it from the same origin.
// The data comes from Make Me a Hanzi and is distributed under the Arphic
// Public License; its license text is copied along with it.
import { copyFile, mkdir, readdir, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

let source;
try {
  source = path.dirname(require.resolve('hanzi/data/ARPHICPL.txt', { paths: [root] }));
} catch {
  console.error('sync-hanzi-data: the "hanzi" package is not installed. Run npm install.');
  process.exit(1);
}
const target = path.join(root, 'public', 'hanzi-data');
await mkdir(target, { recursive: true });

const names = (await readdir(source)).filter((name) => /^d\d\d\.json$/.test(name) || name === 'ARPHICPL.txt');
const chunks = names.filter((name) => name.endsWith('.json'));
if (chunks.length !== 64) {
  console.error(`sync-hanzi-data: expected 64 data chunks in ${source}, found ${chunks.length}.`);
  process.exit(1);
}
let copied = 0;
for (const name of names) {
  const from = path.join(source, name);
  const to = path.join(target, name);
  const [a, b] = await Promise.all([stat(from), stat(to).catch(() => null)]);
  if (b && b.size === a.size && b.mtimeMs >= a.mtimeMs) continue;
  await copyFile(from, to);
  copied += 1;
}
console.log(`sync-hanzi-data: ${names.length} files in public/hanzi-data (${copied} updated).`);
