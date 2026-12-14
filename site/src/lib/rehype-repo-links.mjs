// Rewrites relative links inside the repo's markdown docs so they work on the site:
//   docs/**/x.md#anchor  -> /docs/<id>/#anchor   (a page on this site)
//   anything else in repo -> the file on GitHub   (part-2-config, deck, README…)
//   external links        -> open in a new tab
import { statSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const GITHUB = 'https://github.com/Omkaragrawal/orenda-takehome';
// Links to repo files point at the commit the site was built from, so they match what the page shows.
const REF = process.env.GITHUB_SHA || 'main';

/** Site URL for a repo-relative path, or null if it isn't a markdown doc. */
export function docUrl(repoPath) {
  const m = repoPath.match(/^docs\/(.+)\.md$/);
  return m ? `/docs/${m[1].toLowerCase()}/` : null;
}

function rewrite(href, fromFile) {
  if (/^(https?:|mailto:|#)/.test(href)) return { href, external: /^https?:/.test(href) };
  const [path, hash = ''] = href.split('#');
  const abs = resolve(dirname(fromFile), path);
  const repoPath = relative(REPO, abs).split(sep).join('/');
  if (repoPath.startsWith('..')) return { href, external: false };
  const site = docUrl(repoPath);
  if (site) return { href: site + (hash ? `#${hash}` : ''), external: false };
  let kind = path.endsWith('/') ? 'tree' : 'blob';
  try {
    kind = statSync(abs).isDirectory() ? 'tree' : 'blob';
  } catch {
    // not on disk: keep the guess from the trailing slash
  }
  return { href: `${GITHUB}/${kind}/${REF}/${repoPath}${hash ? `#${hash}` : ''}`, external: true };
}

function walk(node, fn) {
  fn(node);
  for (const child of node.children ?? []) walk(child, fn);
}

export default function rehypeRepoLinks() {
  return (tree, file) => {
    const from = file.path || file.history?.[0];
    if (!from) return;
    walk(tree, (node) => {
      if (node.type !== 'element' || node.tagName !== 'a' || typeof node.properties?.href !== 'string') return;
      const { href, external } = rewrite(node.properties.href, from);
      node.properties.href = href;
      if (external) {
        node.properties.target = '_blank';
        node.properties.rel = 'noopener';
      }
    });
  };
}
