// Copies the deck exports and diagrams from the repo into public/generated/,
// so the site serves the exact files that are committed in the repo.
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(site, '..');
const out = join(site, 'public', 'generated');
mkdirSync(out, { recursive: true });
for (const [from, to] of [
  ['deck/slides.pdf', 'slides.pdf'],
  ['deck/slides.pptx', 'slides.pptx'],
  ['docs/part-1/hld.svg', 'hld.svg'],
]) {
  cpSync(join(repo, from), join(out, to));
}
console.log('copied deck and diagrams to public/generated/');
