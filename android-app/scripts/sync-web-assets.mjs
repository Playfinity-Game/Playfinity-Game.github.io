import { cp, mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '..');
const repoRoot = path.resolve(appDir, '..');
const webDir = path.join(appDir, 'www');

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

await rm(webDir, { recursive: true, force: true });
await mkdir(webDir, { recursive: true });

const entries = [
  'index.html',
  'assets',
  'data',
  'guessmoji-puzzles.json',
  'price-questions.json'
];

for (const entry of entries) {
  const source = path.join(repoRoot, entry);
  if (!(await exists(source))) {
    throw new Error(`Benötigte PLAYFINITY-Datei fehlt: ${entry}`);
  }
  await cp(source, path.join(webDir, entry), { recursive: true, force: true });
}

console.log('PLAYFINITY-Webdateien wurden ausschließlich nach android-app/www kopiert.');
console.log('Die Originaldateien im Repository-Root wurden nicht verändert.');
