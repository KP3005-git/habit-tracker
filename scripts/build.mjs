import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = join(root, 'dist');
await rm(dist, { recursive: true, force: true });
await mkdir(dist);
for (const entry of ['index.html', 'manifest.json', 'src', 'assets']) {
  await cp(join(root, entry), join(dist, entry), { recursive: true });
}

const files = (await readdir(dist, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name).slice(dist.length + 1))
  .sort();
const template = await readFile(join(root, 'scripts/sw-template.js'), 'utf8');
const hash = createHash('sha256').update(template);
for (const file of files) hash.update(JSON.stringify(file)).update(await readFile(join(dist, file)));

await writeFile(join(dist, 'sw.js'), template
  .replace('__VERSION__', hash.digest('hex').slice(0, 16))
  .replace('/* SHELL_FILES */ []', JSON.stringify(files)));
console.log('Built offline shell in dist.');
