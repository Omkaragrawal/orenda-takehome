import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';

// The site renders the repo's own docs, so the site and the docs can never disagree.
const docs = defineCollection({
  loader: glob({ pattern: '**/*.md', base: '../docs' }),
});

export const collections = { docs };
