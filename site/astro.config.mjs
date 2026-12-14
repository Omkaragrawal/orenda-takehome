import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import rehypeRepoLinks from './src/lib/rehype-repo-links.mjs';

export default defineConfig({
  site: 'https://orenda-takehome.omkaragrawal.dev',
  markdown: {
    processor: unified({ rehypePlugins: [rehypeRepoLinks] }),
    syntaxHighlight: { type: 'shiki', excludeLangs: ['mermaid'] },
    shikiConfig: { themes: { light: 'github-light', dark: 'github-dark' } },
  },
});
