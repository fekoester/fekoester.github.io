// Long-form articles, one per project page: src/content/posts/<project slug>.md
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const posts = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/posts' }),
  schema: z.object({
    // ISO date of the last substantive edit (shown on the page and in structured data)
    updated: z.string(),
    // optional SEO description; defaults to the project summary
    description: z.string().optional(),
  }),
});

export const collections = { posts };
